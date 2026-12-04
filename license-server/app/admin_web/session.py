"""Stateless signed session cookie and CSRF tokens (stdlib hmac/sha256 only)."""
from __future__ import annotations

import hashlib
import hmac
import json
import secrets

from ..util import b64u_decode, b64u_encode

COOKIE_NAME = "__Host-admin_session"
MAX_SESSION_SECONDS = 12 * 3600  # absolute cap, regardless of activity
LOGIN_CSRF_TTL = 3600


def _mac(secret: bytes, data: bytes) -> str:
    return b64u_encode(hmac.new(secret, data, hashlib.sha256).digest())


def new_payload(login: str, now: int) -> dict:
    return {"l": login, "i": int(now), "s": int(now), "n": secrets.token_hex(16)}


def sign(secret: bytes, payload: dict) -> str:
    body = b64u_encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode())
    return f"{body}.{_mac(secret, b'session|' + body.encode())}"


def verify(secret: bytes, cookie: str | None, login: str, now: int, idle: int) -> dict | None:
    """Return the payload when the cookie is authentic, belongs to `login`, and is neither idle nor too old."""
    try:
        body, mac = (cookie or "").split(".")
        if not hmac.compare_digest(mac, _mac(secret, b"session|" + body.encode())):
            return None
        p = json.loads(b64u_decode(body))
        if p["l"] != login or now - p["s"] > idle or now - p["i"] > MAX_SESSION_SECONDS or p["s"] > now + 60:
            return None
        return p
    except (ValueError, TypeError, KeyError, UnicodeError):
        return None


def csrf_for(secret: bytes, payload: dict) -> str:
    return _mac(secret, b"csrf|" + payload["n"].encode())


def login_csrf(secret: bytes, login: str, now: int) -> str:
    """Pre-session token for the login form: bound to the identity header and an hourly bucket."""
    bucket = int(now) // LOGIN_CSRF_TTL
    return _mac(secret, f"login-csrf|{login}|{bucket}".encode())


def login_csrf_ok(secret: bytes, login: str, now: int, token: str) -> bool:
    bucket = int(now) // LOGIN_CSRF_TTL
    return any(hmac.compare_digest(token or "", _mac(secret, f"login-csrf|{login}|{b}".encode()))
               for b in (bucket, bucket - 1))
