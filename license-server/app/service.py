"""License business logic: device proof verification, activation and lease issuing."""
from __future__ import annotations

import json
import logging
import re
import sqlite3
import uuid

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


def status(conn, now, device_id, activation_id) -> dict:
    act, lic = _own_activation(conn, device_id, activation_id)
    active = conn.execute("SELECT COUNT(*) FROM activations WHERE license_id=? AND status='active'",
                          (lic["id"],)).fetchone()[0]
    return {"activation": {"id": activation_id, "status": act["status"], "created_at": act["created_at"],
                           "last_renewed_at": act["last_renewed_at"]},
            "license": license_summary(lic), "active_devices": active, "server_time": now}
