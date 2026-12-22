"""License business logic: device proof verification, activation and lease issuing."""
from __future__ import annotations

import json
import logging
import re
import sqlite3
import uuid
from datetime import datetime, time as dtime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from . import audit, db, security, signing
from .errors import ApiError

log = logging.getLogger("license.service")

LICENSE_SQL = ("SELECT l.*, p.max_devices, p.features_json, p.name AS plan_name "
               "FROM licenses l JOIN plans p ON p.code = l.plan_code ")
_NONCE_RE = re.compile(r"^[A-Za-z0-9_\-]{8,64}$")


def key_ref(lic) -> str:
    return f"{lic['key_prefix']}…{lic['key_last4']}#{lic['key_hash'][:8]}"


def signer_for(conn, settings) -> signing.Signer:
    try:
        return signing.Signer.load(conn, settings.signing_key_dir)
    except signing.SigningError:
        log.error("no usable signing key; run `admin keys generate`")
        raise ApiError("server_error", "service not ready") from None


def build_lease(signer, settings, lic, activation_public_id, device_id, now) -> str:
    return signer.sign({
        "v": 1,
        "license_id": lic["public_id"],
        "plan": lic["plan_code"],
        "features": json.loads(lic["features_json"] or "{}"),
        "device_id": device_id,
        "activation_id": activation_public_id,
        "issued_at": now,
        "not_before": now,
        "lease_expires_at": min(now + settings.lease_ttl_seconds, lic["expires_at"]),
        "license_expires_at": lic["expires_at"],
        "grace": "none",
        "status": "active",
        "server_time": now,
    })


def license_summary(lic) -> dict:
    return {"plan": lic["plan_code"], "plan_name": lic["plan_name"], "max_devices": lic["max_devices"],
            "expires_at": lic["expires_at"], "status": lic["status"]}


def ensure_license_usable(lic, now) -> None:
    if lic["status"] == "revoked":
        raise ApiError("license_revoked", "license has been revoked")
    if lic["status"] == "suspended":
        raise ApiError("license_suspended", "license is suspended")
    if lic["expires_at"] <= now:
        raise ApiError("license_expired", "license has expired")


def verify_proof(conn, settings, now, method, path, body: bytes, headers, pub_b64u: str | None = None) -> str:
    """Check the device proof-of-possession. Returns the device id. Consumes the nonce (committed)."""
    dev_id = headers.get("x-device-id")
    ts_raw = headers.get("x-timestamp")
    nonce = headers.get("x-nonce")
    sig = headers.get("x-signature")
    if not (dev_id and ts_raw and nonce and sig):
        raise ApiError("invalid_signature", "missing proof headers")
    try:
        ts = int(ts_raw)
    except ValueError:
        raise ApiError("invalid_signature", "bad timestamp") from None
    if abs(now - ts) > settings.skew_seconds:
        raise ApiError("stale_timestamp", "request timestamp outside allowed window; check the device clock",
                       extra={"server_time": now})
    if not _NONCE_RE.match(nonce):
        raise ApiError("invalid_signature", "bad nonce")
    if pub_b64u is None:
        row = conn.execute("SELECT public_key FROM devices WHERE id=?", (dev_id,)).fetchone()
        if row is None:
            raise ApiError("activation_not_found", "unknown device")
        pub_b64u = row["public_key"]
    try:
        if security.device_id_for(pub_b64u) != dev_id:
            raise ApiError("invalid_signature", "device id mismatch")
    except ValueError:
        raise ApiError("invalid_signature", "bad device key") from None
    if not security.verify_signature(pub_b64u, security.canonical_string(method, path, body, ts_raw, nonce), sig):
        raise ApiError("invalid_signature", "signature check failed")
    with db.tx(conn):
        conn.execute("DELETE FROM nonces WHERE expires_at < ?", (now,))
        try:
            conn.execute("INSERT INTO nonces(device_id, nonce, expires_at) VALUES(?,?,?)",
                         (dev_id, nonce, now + settings.nonce_ttl_seconds))
        except sqlite3.IntegrityError:
            raise ApiError("replayed_nonce", "nonce already used") from None
    return dev_id


def _masked_devices(conn, license_id):
    rows = conn.execute("SELECT a.label, a.device_id FROM activations a WHERE a.license_id=? AND a.status='active' "
                        "ORDER BY a.id", (license_id,)).fetchall()
    return [{"label": r["label"] or "", "device_id": r["device_id"][:8] + "…"} for r in rows]


def activate(conn, settings, limiter, now, ip, req, device_id) -> dict:
    norm = security.normalize_key(req.license_key)
    kh = security.hash_key(settings.license_key_pepper, norm or req.license_key.strip())
    limiter.check_key(kh, now)
    signer = signer_for(conn, settings)
    outcome = "created"
    with db.tx(conn):
        lic = conn.execute(LICENSE_SQL + "WHERE l.key_hash=?", (kh,)).fetchone() if norm else None
        if lic is None or not security.key_hash_equal(lic["key_hash"], kh):
            limiter.record_failure(kh, now)
            log.warning("activation rejected: invalid_license ref=#%s ip=%s", kh[:8], ip)
            raise ApiError("invalid_license", "license key not recognized")
        try:
            ensure_license_usable(lic, now)
        except ApiError as e:
            log.warning("activation rejected: %s ref=%s", e.code, key_ref(lic))
            raise
        existing = conn.execute("SELECT * FROM activations WHERE license_id=? AND device_id=?",
                                (lic["id"], device_id)).fetchone()
        if existing is not None and existing["status"] == "active":
            outcome = "refreshed"
        else:
            used = conn.execute("SELECT COUNT(*) FROM activations WHERE license_id=? AND status='active'",
                                (lic["id"],)).fetchone()[0]
            if used >= lic["max_devices"]:
                log.warning("activation rejected: device_limit_reached ref=%s", key_ref(lic))
                raise ApiError("device_limit_reached", "all device seats are in use; deactivate one first",
                               extra={"max_devices": lic["max_devices"], "devices": _masked_devices(conn, lic["id"])})
            outcome = "created" if existing is None else "reactivated"
        conn.execute("INSERT OR IGNORE INTO devices(id, public_key, created_at) VALUES(?,?,?)",
                     (device_id, req.device_pub, now))
        if existing is None:
            act_id = "act_" + uuid.uuid4().hex[:16]
            conn.execute("INSERT INTO activations(public_id, license_id, device_id, label, app_version, request_id,"
                         " status, created_at, last_renewed_at) VALUES(?,?,?,?,?,?, 'active', ?, ?)",
                         (act_id, lic["id"], device_id, req.device_label, req.app_version, req.request_id, now, now))
        else:
            act_id = existing["public_id"]
            conn.execute("UPDATE activations SET status='active', deactivated_at=NULL, label=COALESCE(?, label),"
                         " app_version=COALESCE(?, app_version), request_id=?, last_renewed_at=? WHERE id=?",
                         (req.device_label, req.app_version, req.request_id, now, existing["id"]))
        audit.log(conn, "device:" + device_id[:8], "activation." + outcome, "activation", act_id, now,
                  {"license": lic["public_id"], "key_ref": key_ref(lic), "app_version": req.app_version})
    limiter.record_success(kh)
    log.info("activation %s ref=%s act=%s", outcome, key_ref(lic), act_id)
    return {"activation_id": act_id, "lease": build_lease(signer, settings, lic, act_id, device_id, now),
            "license": license_summary(lic), "server_time": now}


def _own_activation(conn, device_id, activation_id):
    """Activation row owned by this device, or activation_not_found (never reveals others' activations)."""
    act = conn.execute("SELECT * FROM activations WHERE public_id=? AND device_id=?",
                       (activation_id, device_id)).fetchone()
    if act is None:
        raise ApiError("activation_not_found", "activation not found for this device")
    lic = conn.execute(LICENSE_SQL + "WHERE l.id=?", (act["license_id"],)).fetchone()
    return act, lic


def renew(conn, settings, now, client_ts, device_id, activation_id) -> dict:
    signer = signer_for(conn, settings)
    denied = None
    with db.tx(conn):
        act, lic = _own_activation(conn, device_id, activation_id)
        if act["status"] != "active":
            raise ApiError("activation_not_found", "activation was deactivated")
        try:
            ensure_license_usable(lic, now)
        except ApiError as e:
            denied = e
        else:
            hint = act["last_client_time_hint"]
            if hint is not None and client_ts < hint - settings.clock_rollback_tolerance_seconds:
                raise ApiError("clock_rollback_detected", "device clock moved backwards; fix the system clock",
                               extra={"server_time": now})
            conn.execute("UPDATE activations SET last_renewed_at=?, last_client_time_hint=? WHERE id=?",
                         (now, max(client_ts, hint or 0), act["id"]))
            audit.log(conn, "device:" + device_id[:8], "renew.ok", "activation", activation_id, now,
                      {"license": lic["public_id"]})
        if denied:
            audit.log(conn, "device:" + device_id[:8], "renew.denied", "activation", activation_id, now,
                      {"license": lic["public_id"], "code": denied.code})
    if denied:
        log.warning("renew denied: %s ref=%s act=%s", denied.code, key_ref(lic), activation_id)
        raise denied
    log.info("renew ok ref=%s act=%s", key_ref(lic), activation_id)
    return {"activation_id": activation_id, "lease": build_lease(signer, settings, lic, activation_id, device_id, now),
            "license": license_summary(lic), "server_time": now}


def deactivate(conn, now, device_id, activation_id) -> dict:
    with db.tx(conn):
        act, lic = _own_activation(conn, device_id, activation_id)
        if act["status"] == "active":
            conn.execute("UPDATE activations SET status='deactivated', deactivated_at=? WHERE id=?", (now, act["id"]))
            audit.log(conn, "device:" + device_id[:8], "activation.deactivated", "activation", activation_id, now,
                      {"license": lic["public_id"], "by": "device"})
            log.info("deactivated ref=%s act=%s", key_ref(lic), activation_id)
    return {"activation_id": activation_id, "status": "deactivated", "server_time": now}


# ---- daily generation quota ---------------------------------------------------------------------------------
USAGE_ACTIONS = frozenset({"generate", "generate_dtf"})
REFUND_WINDOW_SECONDS = 600
# consumed + refunded rows per day are capped at limit * factor so consume/refund churn cannot grow the table.
ATTEMPT_FACTOR = 10
try:
    QUOTA_TZ = ZoneInfo("America/Guayaquil")
except ZoneInfoNotFoundError:  # slim images without tzdata; Ecuador mainland has no DST (UTC-5 all year)
    QUOTA_TZ = timezone(timedelta(hours=-5), "America/Guayaquil")


def _local_day(now):
    """(YYYY-MM-DD in Guayaquil, ISO of the next local midnight, its epoch seconds)."""
    local = datetime.fromtimestamp(now, QUOTA_TZ)
    reset = datetime.combine(local.date() + timedelta(days=1), dtime.min, tzinfo=QUOTA_TZ)
    return local.date().isoformat(), reset.isoformat(), int(reset.timestamp())


def _daily_limit(lic):
    """Plan daily generation limit, or None when the plan is unlimited (or has no quota feature)."""
    features = json.loads(lic["features_json"] or "{}")
    limit = features.get("daily_generations") if isinstance(features, dict) else None
    return limit if isinstance(limit, int) and not isinstance(limit, bool) and limit >= 0 else None


def _used_today(conn, license_id, day):
    return conn.execute("SELECT COUNT(*) FROM generation_usage WHERE license_id=? AND usage_day=? AND status='consumed'",
                        (license_id, day)).fetchone()[0]


def _attempts_today(conn, license_id, day):
    return conn.execute("SELECT COUNT(*) FROM generation_usage WHERE license_id=? AND usage_day=?",
                        (license_id, day)).fetchone()[0]


def _usage_view(limit, used, attempts, now):
    """remaining = what the user can still consume: bounded by both unused generations and unused attempts."""
    _, iso, ts = _local_day(now)
    remaining = min(limit - used, max(limit, 1) * ATTEMPT_FACTOR - attempts)
    return {"limit": limit, "remaining": max(remaining, 0), "resets_at": iso, "resets_at_ts": ts}


def consume_usage(conn, now, device_id, activation_id, request_id, action) -> dict:
    day, iso, ts = _local_day(now)
    with db.tx(conn):
        act, lic = _own_activation(conn, device_id, activation_id)
        if act["status"] != "active":
            raise ApiError("activation_not_found", "activation was deactivated")
        ensure_license_usable(lic, now)
        limit = _daily_limit(lic)
        if limit is None:
            return {"allowed": True, "unlimited": True, "server_time": now}
        row = conn.execute("SELECT * FROM generation_usage WHERE license_id=? AND request_id=?",
                           (lic["id"], request_id)).fetchone()
        if row is not None:
            if (row["action"] in ("cancelled", "generate_dtf") or action == "generate_dtf") and (
                    row["action"] not in (action, "cancelled") or row["activation_id"] != activation_id):
                raise ApiError("bad_request", "request ID already used for another generation")
            if row["status"] == "refunded":
                raise ApiError("request_refunded", "this request was refunded; use a new request_id")
            view = _usage_view(limit, _used_today(conn, lic["id"], day), _attempts_today(conn, lic["id"], day), now)
            return {"allowed": True, "unlimited": False, **view, "server_time": now}
        used = _used_today(conn, lic["id"], day)
        attempts = _attempts_today(conn, lic["id"], day)
        if used >= limit or attempts >= max(limit, 1) * ATTEMPT_FACTOR:
            raise ApiError("daily_limit_reached", "daily generation limit reached",
                           extra={"limit": limit, "remaining": 0, "resets_at": iso, "resets_at_ts": ts})
        conn.execute("INSERT INTO generation_usage(license_id, activation_id, request_id, usage_day, action, status,"
                     " created_at) VALUES(?,?,?,?,?, 'consumed', ?)",
                     (lic["id"], activation_id, request_id, day, action, now))
        return {"allowed": True, "unlimited": False, **_usage_view(limit, used + 1, attempts + 1, now), "server_time": now}


def refund_usage(conn, now, device_id, activation_id, request_id, *, cancel_pending=False) -> dict:
    day, iso, ts = _local_day(now)
    with db.tx(conn):
        act, lic = _own_activation(conn, device_id, activation_id)
        if act["status"] != "active":
            raise ApiError("activation_not_found", "activation was deactivated")
        limit = _daily_limit(lic)
        if limit is None:
            return {"refunded": False, "unlimited": True, "server_time": now}
        row = conn.execute("SELECT * FROM generation_usage WHERE license_id=? AND request_id=?",
                           (lic["id"], request_id)).fetchone()
        if row is not None and row["activation_id"] != activation_id:
            raise ApiError("usage_not_found", "no such usage for this activation")
        if row is None:
            if not cancel_pending:
                raise ApiError("usage_not_found", "no such usage for this activation")
            if _attempts_today(conn, lic["id"], day) >= max(limit, 1) * ATTEMPT_FACTOR:
                raise ApiError("daily_limit_reached", "daily generation limit reached",
                               extra={"limit": limit, "remaining": 0, "resets_at": iso, "resets_at_ts": ts})
            # A delayed consume sees this refunded row instead of reserving quota.
            conn.execute("INSERT INTO generation_usage(license_id, activation_id, request_id, usage_day, action,"
                         " status, created_at, refunded_at) VALUES(?,?,?,?, 'cancelled', 'refunded', ?, ?)",
                         (lic["id"], activation_id, request_id, day, now, now))
        elif row["status"] == "consumed":
            if now - row["created_at"] > REFUND_WINDOW_SECONDS:
                raise ApiError("refund_window_expired", "refund window has passed")
            conn.execute("UPDATE generation_usage SET status='refunded', refunded_at=? WHERE id=?", (now, row["id"]))
        view = _usage_view(limit, _used_today(conn, lic["id"], day),
                           _attempts_today(conn, lic["id"], day), now)
        return {"refunded": True, "unlimited": False, **view, "server_time": now}


def usage_summary(conn, lic, now):
    limit = _daily_limit(lic)
    if limit is None:
        return {"limit": None, "remaining": None, "resets_at": None, "resets_at_ts": None}
    day = _local_day(now)[0]
    return _usage_view(limit, _used_today(conn, lic["id"], day), _attempts_today(conn, lic["id"], day), now)


def status(conn, now, device_id, activation_id) -> dict:
    act, lic = _own_activation(conn, device_id, activation_id)
    active = conn.execute("SELECT COUNT(*) FROM activations WHERE license_id=? AND status='active'",
                          (lic["id"],)).fetchone()[0]
    return {"activation": {"id": activation_id, "status": act["status"], "created_at": act["created_at"],
                           "last_renewed_at": act["last_renewed_at"]},
            "license": license_summary(lic), "active_devices": active, "usage": usage_summary(conn, lic, now),
            "server_time": now}
