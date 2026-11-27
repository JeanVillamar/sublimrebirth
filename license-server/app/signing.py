"""Ed25519 lease signing with key ids (kid) and multi-key verification."""
from __future__ import annotations

import json
import os
import secrets
import sqlite3

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

from .util import b64u_decode, b64u_encode


class SigningError(Exception):
    pass


class LeaseError(Exception):
    """Lease token is malformed, tampered with, or signed by an unknown key."""


def canonical(obj) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")


def _raw_public(priv: Ed25519PrivateKey) -> bytes:
    return priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def generate_key(conn: sqlite3.Connection, key_dir: str, now: int) -> str:
    """Create a new active key. Private seed goes to <key_dir>/<kid>.key (0600); only the public half is stored in DB."""
    priv = Ed25519PrivateKey.generate()
    kid = "k" + secrets.token_hex(4)
    seed = priv.private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw,
                              serialization.NoEncryption())
    os.makedirs(key_dir, exist_ok=True)
    path = os.path.join(key_dir, kid + ".key")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as fh:
        fh.write(b64u_encode(seed))
    conn.execute("INSERT INTO signing_keys(kid, public_key, status, created_at) VALUES(?,?,'active',?)",
                 (kid, b64u_encode(_raw_public(priv)), now))
    return kid


def retire_key(conn: sqlite3.Connection, kid: str) -> None:
    cur = conn.execute("UPDATE signing_keys SET status='retired' WHERE kid=?", (kid,))
    if cur.rowcount != 1:
        raise SigningError("unknown kid")


def list_public_keys(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT kid, public_key, status FROM signing_keys ORDER BY created_at, kid").fetchall()
    return [{"kid": r["kid"], "public_key": r["public_key"], "status": r["status"]} for r in rows]


class Signer:
    def __init__(self, kid: str, priv: Ed25519PrivateKey):
        self.kid = kid
        self._priv = priv

    @classmethod
    def load(cls, conn: sqlite3.Connection, key_dir: str) -> "Signer":
        rows = conn.execute("SELECT kid FROM signing_keys WHERE status='active' "
                            "ORDER BY created_at DESC, rowid DESC").fetchall()
        for r in rows:
            path = os.path.join(key_dir, r["kid"] + ".key")
            if os.path.isfile(path):
                seed = b64u_decode(open(path).read().strip())
                return cls(r["kid"], Ed25519PrivateKey.from_private_bytes(seed))
        raise SigningError("no active signing key available (run: admin keys generate)")

    def sign(self, payload: dict) -> str:
        body = dict(payload, kid=self.kid)
        raw = canonical(body)
        return b64u_encode(raw) + "." + b64u_encode(self._priv.sign(raw))


def verify_lease(token: str, keys: dict[str, str]) -> dict:
    """Verify a lease against {kid: public_key_b64u}. Returns the payload or raises LeaseError."""
    try:
        parts = token.split(".")
        if len(parts) != 2 or not parts[0] or not parts[1]:
            raise LeaseError("malformed token")
        raw = b64u_decode(parts[0])
        sig = b64u_decode(parts[1])
        payload = json.loads(raw)
        pub = keys.get(payload.get("kid"))
        if pub is None:
            raise LeaseError("unknown kid")
        Ed25519PublicKey.from_public_bytes(b64u_decode(pub)).verify(sig, raw)
        return payload
    except LeaseError:
        raise
    except (InvalidSignature, ValueError, TypeError, AttributeError) as exc:
        raise LeaseError("invalid lease") from exc
