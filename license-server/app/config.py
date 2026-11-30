"""Environment-driven configuration. No secrets have defaults."""
from __future__ import annotations

import os
from dataclasses import dataclass


class ConfigError(Exception):
    pass


# Peppers that ship in compose/tests and must never protect real license keys.
KNOWN_DEV_PEPPERS = frozenset({
    "dev-only-pepper-not-for-production-0000",
    "test-pepper-test-pepper-test-pepper",
})
PROD_MIN_PEPPER_LEN = 32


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
        return cls(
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
