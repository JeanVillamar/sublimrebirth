"""Admin password hashing with stdlib scrypt.

Encoded format (one line, safe to keep in a 0400 file):

    scrypt$<N>$<r>$<p>$<salt base64url>$<hash base64url>

N, r, p are stored with the hash so cost can be raised later without breaking old hashes.
"""
from __future__ import annotations

import hashlib
import hmac
import os

from ..util import b64u_decode, b64u_encode

DEFAULT_N = 2 ** 15
DEFAULT_R = 8
DEFAULT_P = 1
DKLEN = 32
MIN_LENGTH = 12


def _scrypt(password: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=DKLEN,
                          maxmem=128 * r * (n + p + 2) + 2 ** 20)


def hash_password(password: str, n: int = DEFAULT_N, r: int = DEFAULT_R, p: int = DEFAULT_P) -> str:
    salt = os.urandom(16)
    digest = _scrypt(password, salt, n, r, p)
    return f"scrypt${n}${r}${p}${b64u_encode(salt)}${b64u_encode(digest)}"


def parse(encoded: str):
    """Return (n, r, p, salt, digest) or None when the string is not a valid encoded hash."""
    try:
        scheme, n, r, p, salt, digest = (encoded or "").strip().split("$")
        n, r, p = int(n), int(r), int(p)
        if scheme != "scrypt" or n < 2 or n & (n - 1) or not (1 <= r <= 32) or not (1 <= p <= 16) or n > 2 ** 20:
            return None
        return n, r, p, b64u_decode(salt), b64u_decode(digest)
    except (ValueError, TypeError):
        return None


def is_valid_hash(encoded: str) -> bool:
    return parse(encoded) is not None


def verify_password(password: str, encoded: str) -> bool:
    parsed = parse(encoded)
    if parsed is None:
        return False
    n, r, p, salt, digest = parsed
    return hmac.compare_digest(_scrypt(password, salt, n, r, p), digest)
