"""Admin web settings and the production start-up guard (mirrors the pepper guard in app.config)."""
from __future__ import annotations

import os
from dataclasses import dataclass

from ..config import ConfigError
from . import passwords

MIN_SECRET_BYTES = 32


def _read(path: str, what: str) -> bytes:
    try:
        with open(path, "rb") as fh:
            return fh.read()
    except OSError as exc:
        raise ConfigError(f"{what} is not readable") from exc


@dataclass(frozen=True)
class AdminSettings:
    allowed_logins: tuple = ()
    password_hash: str = ""
    session_secret: bytes = b""
    session_idle_seconds: int = 1800
    trust_tailscale_headers: bool = True

    @classmethod
    def from_env(cls, env=None) -> "AdminSettings":
        env = os.environ if env is None else env
        prod = (env.get("APP_ENV") or "dev").strip().lower() == "prod"
        logins = tuple(x.strip() for x in (env.get("ADMIN_ALLOWED_LOGINS") or "").split(",") if x.strip())
        if not logins:
            raise ConfigError("ADMIN_ALLOWED_LOGINS must list at least one Tailscale login")
        trust = (env.get("ADMIN_TRUST_TAILSCALE_HEADERS") or "true").strip().lower() in ("1", "true", "yes")
        if prod and not trust:
            raise ConfigError("APP_ENV=prod requires ADMIN_TRUST_TAILSCALE_HEADERS=true")
        try:
            idle = int(env.get("ADMIN_SESSION_IDLE_SECONDS") or 1800)
        except ValueError as exc:
            raise ConfigError("ADMIN_SESSION_IDLE_SECONDS must be an integer") from exc
        if idle < 60:
            raise ConfigError("ADMIN_SESSION_IDLE_SECONDS must be >= 60")

        hash_file = env.get("ADMIN_PASSWORD_HASH_FILE")
        pw_hash = ""
        if hash_file:
            pw_hash = _read(hash_file, "ADMIN_PASSWORD_HASH_FILE").decode("utf-8", "replace").strip()
            if not passwords.is_valid_hash(pw_hash):
                raise ConfigError("ADMIN_PASSWORD_HASH_FILE does not contain a valid scrypt hash")
        elif prod:
            raise ConfigError("APP_ENV=prod requires ADMIN_PASSWORD_HASH_FILE")

        secret_file = env.get("ADMIN_SESSION_SECRET_FILE")
        if secret_file:
            secret = _read(secret_file, "ADMIN_SESSION_SECRET_FILE").strip()
            if len(secret) < MIN_SECRET_BYTES:
                raise ConfigError(f"ADMIN_SESSION_SECRET_FILE must hold at least {MIN_SECRET_BYTES} bytes")
        elif prod:
            raise ConfigError("APP_ENV=prod requires ADMIN_SESSION_SECRET_FILE")
        else:
            secret = os.urandom(MIN_SECRET_BYTES)  # dev only: sessions die with the process
        return cls(allowed_logins=logins, password_hash=pw_hash, session_secret=secret,
                   session_idle_seconds=idle, trust_tailscale_headers=trust)
