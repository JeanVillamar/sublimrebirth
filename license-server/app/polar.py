"""Polar webhook verification (Standard Webhooks) and license fulfillment.

Policy: only a verified `order.paid` issues or extends a license; `order.refunded` revokes it (matches the refund policy page);
`subscription.revoked` suspends it; `subscription.canceled` changes nothing (the license simply expires at period end + grace).
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import logging
import re
import sqlite3
from datetime import datetime, timezone
from decimal import Decimal

from . import audit, claims, db, licenses
from .errors import ApiError

log = logging.getLogger("license.polar")
PERIOD_CODE = {"month": "monthly", "year": "annual"}
_EMAIL = re.compile(r"^[A-Za-z0-9._%+\-]{1,64}@[A-Za-z0-9\-]{1,63}(\.[A-Za-z0-9\-]{1,63})+$")


def normalize_email(raw) -> str | None:
    e = (raw or "").strip().lower() if isinstance(raw, str) else ""
    return e if len(e) <= 254 and _EMAIL.match(e) else None


# ---- signature ------------------------------------------------------------------------------------------------
def _candidate_keys(secret: str) -> list[bytes]:
    keys = []
    try:  # Standard Webhooks: the secret (minus the whsec_ prefix) is base64 of the key
        keys.append(base64.b64decode(secret.removeprefix("whsec_"), validate=True))
    except (binascii.Error, ValueError):
        pass
    keys.append(secret.encode())  # Polar's legacy scheme: UTF-8 bytes of the whole whsec_... string
    return keys


def verify_signature(settings, headers, body: bytes, now: int) -> str:
    """Returns the webhook-id. Raises invalid_signature / stale_timestamp."""
    wid = headers.get("webhook-id")
    ts_raw = headers.get("webhook-timestamp")
    sigs = headers.get("webhook-signature")
    if not (wid and ts_raw and sigs and settings.polar_webhook_secret):
        raise ApiError("invalid_signature", "missing webhook signature headers")
    try:
        ts = int(ts_raw)
    except ValueError:
        raise ApiError("invalid_signature", "bad webhook timestamp") from None
    if abs(int(now) - ts) > settings.polar_webhook_tolerance_seconds:
        raise ApiError("stale_timestamp", "webhook timestamp outside tolerance")
    signed = f"{wid}.{ts}.".encode() + body
    candidates = [base64.b64encode(hmac.new(k, signed, hashlib.sha256).digest()).decode()
                  for k in _candidate_keys(settings.polar_webhook_secret)]
    ok = False
    for part in sigs.split():
        version, _, sig = part.partition(",")
        if version != "v1":
            continue
        for expected in candidates:  # no early exit: constant work per candidate
            ok |= hmac.compare_digest(expected.encode(), sig.encode())
    if not ok:
        raise ApiError("invalid_signature", "invalid webhook signature")
    return wid


# ---- processing -----------------------------------------------------------------------------------------------
class _Unmapped(Exception):
    def __init__(self, order_id, product_id, reason):
        self.order_id, self.product_id, self.reason = order_id, product_id, reason


def process(conn, settings, now: int, webhook_id: str, event: dict) -> dict:
    etype = event.get("type") if isinstance(event, dict) else None
    data = event.get("data") if isinstance(event, dict) else None
    if not isinstance(etype, str) or not isinstance(data, dict):
        raise ApiError("bad_request", "invalid webhook payload")
    try:
        with db.tx(conn):
            try:
                conn.execute("INSERT INTO polar_webhook_events(webhook_id, event_type, received_at) VALUES(?,?,?)",
                             (webhook_id, etype, int(now)))
            except sqlite3.IntegrityError:
                return {"status": "duplicate"}
            claims.purge_expired(conn, now)
            handler = _HANDLERS.get(etype)
            return handler(conn, settings, now, data) if handler else {"status": "ignored"}
    except _Unmapped as exc:  # the webhook id was rolled back, so Polar's retry / manual redelivery can still succeed
        with db.tx(conn):
            audit.log(conn, "polar", "polar.unmapped_product", "order", exc.order_id, now,
                      {"product_id": exc.product_id, "reason": exc.reason})
        log.error("paid order %s not fulfilled: %s (product %s)", exc.order_id, exc.reason, exc.product_id)
        raise ApiError("bad_request", "polar product is not mapped to a plan") from None


def _ts(value) -> int | None:
    if not isinstance(value, str):
        return None
    try:
        return int(datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc).timestamp())
    except ValueError:
        return None


def _amount_text(cents) -> str:
    try:
        return f"{Decimal(int(cents)) / 100:.2f}"
    except (TypeError, ValueError):
        return "0.00"


def _existing_license(conn, sub_id, email, product_id, billing):
    base = ("SELECT l.* FROM polar_orders o JOIN licenses l ON l.id=o.license_id "
            "WHERE l.status != 'revoked' AND o.status='paid' AND ")
    if sub_id:
        return conn.execute(base + "o.subscription_id=? ORDER BY o.created_at DESC LIMIT 1", (sub_id,)).fetchone()
    if billing == "one_time":
        return conn.execute(base + "o.customer_email=? AND o.product_id=? ORDER BY o.created_at DESC LIMIT 1",
                            (email, product_id)).fetchone()
    return None


def _customer_id(conn, email, name, now):
    row = conn.execute("SELECT id FROM customers WHERE lower(email)=? ORDER BY id LIMIT 1", (email,)).fetchone()
    if row:
        return row["id"]
    cur = conn.execute("INSERT INTO customers(name, email, created_at) VALUES(?,?,?)",
                       ((name or email.split("@")[0])[:120], email, int(now)))
    return cur.lastrowid


def _has_reversal(conn, kind, ref_id) -> bool:
    return conn.execute("SELECT 1 FROM polar_reversals WHERE kind=? AND ref_id=?", (kind, ref_id)).fetchone() is not None


def _record_reversal(conn, now, kind, ref_id) -> dict:
    """The refund / revocation arrived before its order was fulfilled: remember it so fulfillment applies it."""
    if isinstance(ref_id, str) and ref_id:
        conn.execute("INSERT OR IGNORE INTO polar_reversals(kind, ref_id, received_at) VALUES(?,?,?)",
                     (kind, ref_id, int(now)))
        return {"status": "recorded"}
    return {"status": "ignored"}


def _order_paid(conn, settings, now, data):
    order_id = data.get("id")
    if not isinstance(order_id, str) or not order_id:
        raise ApiError("bad_request", "order without id")
    if conn.execute("SELECT 1 FROM polar_orders WHERE order_id=?", (order_id,)).fetchone():
        return {"status": "duplicate_order"}
    product_id = data.get("product_id") or (data.get("product") or {}).get("id")
    spec = settings.polar_product_map.get(product_id)
    if spec is None:
        raise _Unmapped(order_id, product_id, "product not in POLAR_PRODUCT_MAP")
    if conn.execute("SELECT 1 FROM plans WHERE code=?", (spec["plan_code"],)).fetchone() is None:
        raise _Unmapped(order_id, product_id, "plan_code does not exist")
    customer = data.get("customer") or {}
    email = normalize_email(customer.get("email"))
    if email is None:
        raise ApiError("bad_request", "order without a valid customer email")
    sub = data.get("subscription") or {}
    sub_id = data.get("subscription_id") or sub.get("id")
    period = PERIOD_CODE[spec["period"]]
    interval = sub.get("recurring_interval") if spec["billing"] == "subscription" else None
    if interval in PERIOD_CODE and PERIOD_CODE[interval] != period:
        # Polar's subscription is the source of truth for what was charged; a disagreeing map is a config mistake.
        audit.log(conn, "polar", "polar.period_mismatch", "order", order_id, now,
                  {"product_id": product_id, "map_period": period, "polar_period": PERIOD_CODE[interval]})
        log.warning("order %s: product map says %s but Polar bills %s; using Polar's period (product %s)",
                    order_id, period, PERIOD_CODE[interval], product_id)
        period = PERIOD_CODE[interval]
    seconds = licenses.PERIOD_SECONDS[period]
    grace = settings.license_grace_seconds
    period_end = _ts(sub.get("current_period_end")) if spec["billing"] == "subscription" else None
    if period_end is not None and period_end <= now:
        period_end = None
    checkout_id = data.get("checkout_id")
    chash = claims.checkout_hash(settings, checkout_id) if isinstance(checkout_id, str) and checkout_id else None
    source_ts = _ts(data.get("created_at"))
    refunded_early = _has_reversal(conn, "order", order_id)
    existing = _existing_license(conn, sub_id, email, product_id, spec["billing"])
    key = None
    if existing is not None:
        newest = conn.execute("SELECT MAX(source_ts) FROM polar_orders WHERE license_id=? AND status='paid'",
                              (existing["id"],)).fetchone()[0]
        stale = source_ts is not None and newest is not None and source_ts < newest
        new_exp = existing["expires_at"]
        if not refunded_early:
            base = max(existing["expires_at"], now + grace)
            new_exp = max(existing["expires_at"], period_end + grace) if period_end else base + seconds
            if stale:  # an older payment arrived late: extend the expiry but keep the newer plan and period
                conn.execute("UPDATE licenses SET expires_at=? WHERE id=?", (new_exp, existing["id"]))
            else:
                conn.execute("UPDATE licenses SET expires_at=?, period=?, plan_code=? WHERE id=?",
                             (new_exp, period, spec["plan_code"], existing["id"]))
        license_id, public_id, kind, status = existing["id"], existing["public_id"], "extended", "renewed"
        if refunded_early and existing["status"] != "revoked":  # same end state as paid, then refunded
            conn.execute("UPDATE licenses SET status='revoked' WHERE id=?", (license_id,))
            audit.log(conn, "polar", "license.revoke", "license", public_id, now,
                      {"from": existing["status"], "reason": "polar_refund_before_fulfillment", "order_id": order_id})
    else:
        new_exp = (period_end or (now + seconds)) + grace
        cust = _customer_id(conn, email, customer.get("name"), now)
        lic = licenses.insert_license(conn, settings, cust, spec["plan_code"], period, new_exp, now, actor="polar")
        license_id, public_id, kind, status, key = lic["id"], lic["public_id"], "new", "fulfilled", lic["key"]
        if refunded_early:
            conn.execute("UPDATE licenses SET status='revoked' WHERE id=?", (license_id,))
            audit.log(conn, "polar", "license.revoke", "license", public_id, now,
                      {"from": "active", "reason": "polar_refund_before_fulfillment", "order_id": order_id})
        elif sub_id and _has_reversal(conn, "subscription", sub_id):
            conn.execute("UPDATE licenses SET status='suspended' WHERE id=?", (license_id,))
            audit.log(conn, "polar", "license.suspend", "license", public_id, now,
                      {"from": "active", "reason": "polar_revoked_before_fulfillment", "subscription_id": sub_id})
    if refunded_early:
        key = None  # a refunded order never gets a revealable key
    conn.execute("INSERT INTO polar_orders(order_id, license_id, product_id, subscription_id, customer_email, kind,"
                 " status, created_at, source_ts) VALUES(?,?,?,?,?,?,?,?,?)",
                 (order_id, license_id, product_id, sub_id, email, kind, "refunded" if refunded_early else "paid",
                  int(now), source_ts))
    conn.execute("INSERT INTO payments(license_id, amount_text, currency, reference, period, verified_by, created_at)"
                 " VALUES(?,?,?,?,?, 'polar', ?)",
                 (license_id, _amount_text(data.get("total_amount")), str(data.get("currency") or "usd").upper(),
                  order_id, period, int(now)))
    if chash:
        conn.execute("INSERT OR IGNORE INTO checkout_claims(checkout_hash, order_id, key_enc, expires_at)"
                     " VALUES(?,?,?,?)",
                     (chash, order_id, claims.seal(settings, chash, key) if key else None,
                      int(now) + settings.claim_ttl_seconds))
    audit.log(conn, "polar", "polar.order_fulfilled", "license", public_id, now,
              {"order_id": order_id, "kind": kind, "plan": spec["plan_code"], "period": period,
               "billing_reason": data.get("billing_reason"), "new_expires_at": new_exp,
               "claimable": bool(chash and key), "checkout_ref": chash[:8] if chash else None})
    if key is not None and not chash:  # nothing to show on a success page: the owner must hand the key over
        audit.log(conn, "polar", "polar.key_needs_manual_delivery", "license", public_id, now, {"order_id": order_id})
    return {"status": status}


def _order_refunded(conn, settings, now, data):
    order_id = data.get("id")
    row = conn.execute("SELECT o.order_id, o.license_id, l.public_id, l.status FROM polar_orders o "
                       "JOIN licenses l ON l.id=o.license_id WHERE o.order_id=?", (order_id,)).fetchone()
    if row is None:
        return _record_reversal(conn, now, "order", order_id)
    conn.execute("UPDATE polar_orders SET status='refunded' WHERE order_id=?", (order_id,))
    conn.execute("UPDATE checkout_claims SET key_enc=NULL WHERE order_id=?", (order_id,))
    if row["status"] == "revoked":
        return {"status": "already_revoked"}
    conn.execute("UPDATE licenses SET status='revoked' WHERE id=?", (row["license_id"],))
    audit.log(conn, "polar", "license.revoke", "license", row["public_id"], now,
              {"from": row["status"], "reason": "polar_refund", "order_id": order_id})
    return {"status": "revoked"}


def _subscription_revoked(conn, settings, now, data):
    rows = conn.execute("SELECT DISTINCT l.id, l.public_id, l.status FROM polar_orders o JOIN licenses l "
                        "ON l.id=o.license_id WHERE o.subscription_id=?", (data.get("id"),)).fetchall()
    suspended = False
    for r in rows:
        if r["status"] == "active":
            conn.execute("UPDATE licenses SET status='suspended' WHERE id=?", (r["id"],))
            audit.log(conn, "polar", "license.suspend", "license", r["public_id"], now,
                      {"from": "active", "reason": "polar_subscription_revoked"})
            suspended = True
    if not rows:
        return _record_reversal(conn, now, "subscription", data.get("id"))
    return {"status": "suspended" if suspended else "ignored"}


def _subscription_canceled(conn, settings, now, data):
    audit.log(conn, "polar", "polar.subscription_canceled", "subscription", str(data.get("id")), now,
              {"note": "license expires naturally at period end + grace"})
    return {"status": "noted"}


_HANDLERS = {
    "order.paid": _order_paid,
    "order.refunded": _order_refunded,
    "subscription.revoked": _subscription_revoked,
    "subscription.canceled": _subscription_canceled,
}
