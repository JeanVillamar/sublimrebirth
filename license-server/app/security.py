"""License key generation/hashing and device proof-of-possession helpers."""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from .util import b64u_decode

ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"  # Crockford base32
_KEY_RE = re.compile(r"^SUBF(-[0-9A-HJKMNP-TV-Z]{4}){4}$")


def generate_license_key() -> str:
    """16 random base32 chars = 80 bits of entropy."""
    chars = "".join(secrets.choice(ALPHABET) for _ in range(16))
    return "SUBF-" + "-".join(chars[i:i + 4] for i in range(0, 16, 4))


def normalize_key(raw: str) -> str | None:
    """Uppercase, apply Crockford aliases (I,L->1; O->0); None if the format is invalid."""
    s = (raw or "").strip().upper().replace("I", "1").replace("L", "1").replace("O", "0")
    return s if _KEY_RE.match(s) else None


def hash_key(pepper: str, key: str) -> str:
    return hmac.new(pepper.encode(), key.encode(), hashlib.sha256).hexdigest()


def key_hash_equal(a: str, b: str) -> bool:
    return hmac.compare_digest(a, b)


def key_parts(key: str) -> tuple[str, str]:
    return key[:4], key[-4:]


def device_id_for(pub_b64u: str) -> str:
    return hashlib.sha256(b64u_decode(pub_b64u)).hexdigest()


def canonical_string(method: str, path: str, body: bytes, ts: str, nonce: str) -> bytes:
    return f"{method}\n{path}\n{hashlib.sha256(body).hexdigest()}\n{ts}\n{nonce}".encode()


def verify_signature(pub_b64u: str, message: bytes, sig_b64u: str) -> bool:
    try:
        Ed25519PublicKey.from_public_bytes(b64u_decode(pub_b64u)).verify(b64u_decode(sig_b64u), message)
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


def valid_public_key(pub_b64u: str) -> bool:
    try:
        Ed25519PublicKey.from_public_bytes(b64u_decode(pub_b64u))
        return True
    except (ValueError, TypeError):
        return False
