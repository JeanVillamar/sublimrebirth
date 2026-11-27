"""Environment-driven configuration. No secrets have defaults."""
from __future__ import annotations

import os
from dataclasses import dataclass


class ConfigError(Exception):
    pass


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
    skew_seconds: int = 300
    nonce_ttl_seconds: int = 900
    clock_rollback_tolerance_seconds: int = 60

    @classmethod
    def from_env(cls, env=None) -> "Settings":
        env = os.environ if env is None else env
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
        )
