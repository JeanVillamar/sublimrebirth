"""Environment-driven configuration. No secrets have defaults."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
from dataclasses import dataclass, field


class ConfigError(Exception):
    pass


# Peppers that ship in compose/tests and must never protect real license keys.
KNOWN_DEV_PEPPERS = frozenset({
    "dev-only-pepper-not-for-production-0000",
    "test-pepper-test-pepper-test-pepper",
})
PROD_MIN_PEPPER_LEN = 32


VALID_PERIODS = ("month", "year")
VALID_BILLING = ("subscription", "one_time")
DEFAULT_WEB_ORIGINS = ("https://sublimrebirth.com", "https://www.sublimrebirth.com")


def _read_secret_file(path, what):
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read().strip()
    except OSError as exc:
        raise ConfigError(f"{what} is not readable") from exc


def _parse_product_map(raw):
    """Polar product id -> {plan_code, period, billing}. Never echoes the raw value in errors."""
    try:
        data = json.loads(raw)
    except ValueError as exc:
        raise ConfigError("POLAR_PRODUCT_MAP is not valid JSON") from exc
    if not isinstance(data, dict):
        raise ConfigError("POLAR_PRODUCT_MAP must be a JSON object keyed by Polar product id")
    out = {}
    for pid, spec in data.items():
        if not (isinstance(spec, dict) and isinstance(spec.get("plan_code"), str) and spec["plan_code"]
                and spec.get("period") in VALID_PERIODS and spec.get("billing") in VALID_BILLING):
            raise ConfigError(f"POLAR_PRODUCT_MAP entry {pid!r} needs plan_code, period {VALID_PERIODS}, "
                              f"billing {VALID_BILLING}")
        out[str(pid)] = {"plan_code": spec["plan_code"], "period": spec["period"], "billing": spec["billing"]}
    return out


def _int(env, name, default):
    raw = env.get(name)
    if raw is None or raw == "":
        return default
    try:
        v = int(raw)
    except ValueError as exc:
        raise ConfigError(f"{name} must be an integer") from exc
    if v < 0:
        raise ConfigError(f"{name} must be >= 0")
    return v


@dataclass(frozen=True)
class Settings:
    database_path: str = "/data/license.db"
    signing_key_dir: str = "/keys"
    license_key_pepper: str = ""
    lease_ttl_seconds: int = 604800
    rate_limit_ip_per_min: int = 10
    rate_limit_fail_max: int = 5
    rate_limit_fail_window_seconds: int = 600
    rate_limit_lockout_seconds: int = 900
    trust_proxy: bool = False
    log_level: str = "INFO"
    app_env: str = "dev"
    skew_seconds: int = 300
    nonce_ttl_seconds: int = 900
    clock_rollback_tolerance_seconds: int = 60
    # Browser origins allowed to call /v1/* (CEP panels loaded from file:// send Origin: null). Empty disables CORS.
    cors_allow_origins: tuple = ("null",)
    # Website origins allowed on the public browser endpoints only (/v1/free/signup, /v1/checkout/claim).
    allowed_origins: tuple = DEFAULT_WEB_ORIGINS
    public_base_url: str = "https://licencias.sublimrebirth.com"
    # Downloads: read-only directory with the installers plus downloads.json (see docs/PAGOS.md).
    downloads_dir: str = "/srv/downloads"
    download_link_ttl_seconds: int = 86400
    download_link_secret: str = ""  # empty -> derived from the pepper
    # Polar fulfillment (disabled unless POLAR_ENABLED=true).
    polar_enabled: bool = False
    polar_webhook_secret: str = ""
    polar_product_map: dict = field(default_factory=dict)
    polar_webhook_tolerance_seconds: int = 300
    license_grace_seconds: int = 3 * 86400
    claim_ttl_seconds: int = 86400
    free_signup_ip_per_hour: int = 5
    free_signup_email_per_hour: int = 3

    def _derived(self, info: bytes) -> bytes:
        """HKDF-like (HMAC-SHA256 expand) subkey from the pepper, so no extra secret is mandatory."""
        return hmac.new(self.license_key_pepper.encode(), b"subliflow/" + info, hashlib.sha256).digest()

    def download_secret_bytes(self) -> bytes:
        if self.download_link_secret:
            return hashlib.sha256(b"subliflow/download-link/" + self.download_link_secret.encode()).digest()
        return self._derived(b"download-link-v1")

    def claim_key_bytes(self) -> bytes:
        return self._derived(b"checkout-claim-v1")

    @classmethod
    def from_env(cls, env=None) -> "Settings":
        env = os.environ if env is None else env
        app_env = (env.get("APP_ENV") or "dev").strip().lower()
        if app_env not in ("dev", "prod"):
            raise ConfigError("APP_ENV must be 'dev' or 'prod'")
        pepper = env.get("LICENSE_KEY_PEPPER", "")
        pepper_file = env.get("LICENSE_KEY_PEPPER_FILE")
        if pepper_file:  # Docker/Kubernetes secret mounted as a file
            try:
                with open(pepper_file, encoding="utf-8") as fh:
                    pepper = fh.read().strip()
            except OSError as exc:
                raise ConfigError("LICENSE_KEY_PEPPER_FILE is not readable") from exc
        if len(pepper) < 16:
            raise ConfigError("LICENSE_KEY_PEPPER must be set (>= 16 chars)")
        if app_env == "prod" and (len(pepper) < PROD_MIN_PEPPER_LEN or pepper in KNOWN_DEV_PEPPERS):
            raise ConfigError(
                f"APP_ENV=prod requires a real pepper (>= {PROD_MIN_PEPPER_LEN} chars, not a dev/test value); "
                "provide it via LICENSE_KEY_PEPPER_FILE")
        raw_cors = env.get("CORS_ALLOW_ORIGINS")
        cors = ("null",) if raw_cors is None else tuple(o.strip() for o in raw_cors.split(",") if o.strip())
        if "*" in cors:
            raise ConfigError("CORS_ALLOW_ORIGINS must list explicit origins, not '*'")
        raw_origins = env.get("ALLOWED_ORIGINS")
        origins = DEFAULT_WEB_ORIGINS if raw_origins is None else tuple(
            o.strip() for o in raw_origins.split(",") if o.strip())
        if "*" in origins:
            raise ConfigError("ALLOWED_ORIGINS must list explicit origins, not '*'")
        dl_secret = env.get("DOWNLOAD_LINK_SECRET", "")
        if env.get("DOWNLOAD_LINK_SECRET_FILE"):
            dl_secret = _read_secret_file(env["DOWNLOAD_LINK_SECRET_FILE"], "DOWNLOAD_LINK_SECRET_FILE")
        if dl_secret and len(dl_secret) < 16:
            raise ConfigError("DOWNLOAD_LINK_SECRET must be >= 16 chars")
        polar_enabled = env.get("POLAR_ENABLED", "false").strip().lower() in ("1", "true", "yes")
        wh_secret = env.get("POLAR_WEBHOOK_SECRET", "")
        if env.get("POLAR_WEBHOOK_SECRET_FILE"):
            wh_secret = _read_secret_file(env["POLAR_WEBHOOK_SECRET_FILE"], "POLAR_WEBHOOK_SECRET_FILE")
        raw_map = env.get("POLAR_PRODUCT_MAP", "")
        if env.get("POLAR_PRODUCT_MAP_FILE"):
            raw_map = _read_secret_file(env["POLAR_PRODUCT_MAP_FILE"], "POLAR_PRODUCT_MAP_FILE")
        product_map = _parse_product_map(raw_map) if raw_map.strip() else {}
        if polar_enabled and not wh_secret:
            raise ConfigError("POLAR_ENABLED=true requires POLAR_WEBHOOK_SECRET_FILE")
        if polar_enabled and not product_map:
            raise ConfigError("POLAR_ENABLED=true requires POLAR_PRODUCT_MAP or POLAR_PRODUCT_MAP_FILE")
        return cls(
            allowed_origins=origins,
            public_base_url=env.get("PUBLIC_BASE_URL", "https://licencias.sublimrebirth.com").rstrip("/"),
            downloads_dir=env.get("DOWNLOADS_DIR", "/srv/downloads"),
            download_link_ttl_seconds=_int(env, "DOWNLOAD_LINK_TTL_SECONDS", 86400),
            download_link_secret=dl_secret,
            polar_enabled=polar_enabled,
            polar_webhook_secret=wh_secret,
            polar_product_map=product_map,
            license_grace_seconds=_int(env, "LICENSE_GRACE_SECONDS", 3 * 86400),
            claim_ttl_seconds=_int(env, "CLAIM_TTL_SECONDS", 86400),
            free_signup_ip_per_hour=_int(env, "FREE_SIGNUP_IP_PER_HOUR", 5),
            free_signup_email_per_hour=_int(env, "FREE_SIGNUP_EMAIL_PER_HOUR", 3),
            database_path=env.get("DATABASE_PATH", "/data/license.db"),
            signing_key_dir=env.get("SIGNING_KEY_DIR", "/keys"),
            license_key_pepper=pepper,
            lease_ttl_seconds=_int(env, "LEASE_TTL_SECONDS", 604800),
            rate_limit_ip_per_min=_int(env, "RATE_LIMIT_IP_PER_MIN", 10),
            rate_limit_fail_max=_int(env, "RATE_LIMIT_FAIL_MAX", 5),
            rate_limit_fail_window_seconds=_int(env, "RATE_LIMIT_FAIL_WINDOW_SECONDS", 600),
            rate_limit_lockout_seconds=_int(env, "RATE_LIMIT_LOCKOUT_SECONDS", 900),
            trust_proxy=env.get("TRUST_PROXY", "false").strip().lower() in ("1", "true", "yes"),
            log_level=env.get("LOG_LEVEL", "INFO").upper(),
            app_env=app_env,
            cors_allow_origins=cors,
        )
