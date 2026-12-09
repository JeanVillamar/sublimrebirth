"""One-time reveal of a freshly issued license key after an online payment.

The key is generated when the verified Polar webhook arrives; the customer is not there yet, so a copy is kept
AES-GCM encrypted (key derived from the server pepper, bound to the checkout) until the success page claims it once,
or 24 h pass. After that only the hash of the key remains, as for every other license.
"""
from __future__ import annotations

import hashlib
import hmac
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from . import audit, db, downloads
from .errors import ApiError


def checkout_hash(settings, checkout_id: str) -> str:
    return hmac.new(settings.license_key_pepper.encode(), b"checkout:" + checkout_id.encode(), hashlib.sha256).hexdigest()


def seal(settings, chash: str, key: str) -> bytes:
    nonce = os.urandom(12)
    return nonce + AESGCM(settings.claim_key_bytes()).encrypt(nonce, key.encode(), chash.encode())


def unseal(settings, chash: str, blob: bytes) -> str | None:
    try:
        return AESGCM(settings.claim_key_bytes()).decrypt(blob[:12], blob[12:], chash.encode()).decode()
    except (InvalidTag, ValueError):
        return None


def purge_expired(conn, now: int) -> None:
    conn.execute("UPDATE checkout_claims SET key_enc=NULL WHERE key_enc IS NOT NULL AND expires_at <= ?", (int(now),))


def claim(conn, settings, now: int, checkout_id: str) -> tuple[int, dict]:
    """(http status, body). Reveals the key at most once; raises ApiError after committing any destruction."""
    chash = checkout_hash(settings, checkout_id)
    failure = None
    result = None
    with db.tx(conn):
        row = conn.execute(
            "SELECT c.key_enc, c.expires_at, c.claimed_at, o.kind, l.public_id, l.plan_code, l.expires_at AS lic_exp,"
            " l.status, l.key_prefix, l.key_last4 FROM checkout_claims c JOIN polar_orders o ON o.order_id=c.order_id"
            " JOIN licenses l ON l.id=o.license_id WHERE c.checkout_hash=?", (chash,)).fetchone()
        if row is None:
            return 202, {"status": "pending"}
        if row["status"] == "revoked":
            failure = ApiError("license_revoked", "esta compra fue reembolsada; la licencia ya no está vigente")
        elif row["kind"] == "extended":
            result = ("extended", None)
        elif row["key_enc"] is None:
            code = "already_claimed" if row["claimed_at"] is not None else "claim_expired"
            failure = ApiError(code, "la clave de esta compra ya se mostró una vez; escribe a soporte para recibirla de nuevo"
                               if code == "already_claimed" else
                               "venció el plazo para ver la clave; escribe a soporte para recibirla de nuevo")
        elif row["expires_at"] <= now:
            purge_expired(conn, now)
            failure = ApiError("claim_expired", "venció el plazo para ver la clave; escribe a soporte para recibirla de nuevo")
        else:
            key = unseal(settings, chash, bytes(row["key_enc"]))
            if key is None:
                failure = ApiError("server_error", "internal error")
            else:
                conn.execute("UPDATE checkout_claims SET key_enc=NULL, claimed_at=? WHERE checkout_hash=?",
                             (int(now), chash))
                audit.log(conn, "web", "claim.revealed", "license", row["public_id"], now,
                          {"key_ref": f"{row['key_prefix']}…{row['key_last4']}"})
                result = ("ok", key)
    if failure is not None:
        raise failure
    status, key = result
    return 200, {"status": status, "license_key": key, "plan": row["plan_code"], "expires_at": row["lic_exp"],
                 "download_url": downloads.download_url(settings, now, "paid")}
