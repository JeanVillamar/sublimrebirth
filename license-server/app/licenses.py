"""Customer / license data operations shared by the admin CLI and the API tests."""
from __future__ import annotations

from . import audit, db, security


class AdminError(Exception):
    pass


def add_customer(conn, name, email, now, actor="admin") -> int:
    with db.tx(conn):
        cur = conn.execute("INSERT INTO customers(name, email, created_at) VALUES(?,?,?)", (name, email, int(now)))
        audit.log(conn, actor, "customer.add", "customer", cur.lastrowid, now, {"name": name})
    return cur.lastrowid


def insert_license(conn, settings, customer_id, plan_code, period, expires_at, now, actor="admin") -> dict:
    """Create a license inside the caller's transaction. The plaintext key is returned once and never stored."""
    import uuid
    key = security.generate_license_key()
    public_id = "lic_" + uuid.uuid4().hex[:16]
    prefix, last4 = security.key_parts(key)
    cur = conn.execute(
        "INSERT INTO licenses(public_id, customer_id, plan_code, key_hash, key_prefix, key_last4, status,"
        " period, expires_at, created_at) VALUES(?,?,?,?,?,?, 'active', ?,?,?)",
        (public_id, customer_id, plan_code, security.hash_key(settings.license_key_pepper, key),
         prefix, last4, period, int(expires_at), int(now)))
    audit.log(conn, actor, "license.issue", "license", public_id, now,
              {"plan": plan_code, "period": period, "expires_at": int(expires_at), "key_ref": f"{prefix}…{last4}"})
    return {"id": cur.lastrowid, "public_id": public_id, "key": key}


def issue_license(conn, settings, customer_id, plan_code, period, expires_at, now, actor="admin") -> dict:
    """Create a license. The plaintext key is returned once and never stored."""
    with db.tx(conn):
        return insert_license(conn, settings, customer_id, plan_code, period, expires_at, now, actor)


PERIOD_SECONDS = {"monthly": 30 * 86400, "annual": 365 * 86400}
# Free licenses do not expire in practice; the quota, not the expiry, is what limits them.
FREE_PLAN_CODE = "free"
FREE_LICENSE_SECONDS = 3650 * 86400


def _get(conn, public_id):
    row = conn.execute("SELECT * FROM licenses WHERE public_id=?", (public_id,)).fetchone()
    if row is None:
        raise AdminError(f"license not found: {public_id}")
    return row


def set_status(conn, public_id, new_status, now, actor="admin"):
    with db.tx(conn):
        lic = _get(conn, public_id)
        if lic["status"] == "revoked":
            raise AdminError("license is revoked; revocation is terminal (issue a new license)")
        conn.execute("UPDATE licenses SET status=? WHERE id=?", (new_status, lic["id"]))
        action = {"suspended": "license.suspend", "active": "license.resume", "revoked": "license.revoke"}[new_status]
        audit.log(conn, actor, action, "license", public_id, now, {"from": lic["status"]})


def regenerate_key(conn, settings, public_id, now, actor="admin") -> dict:
    """Replace the key of an existing license. The new plaintext key is returned once and never stored.

    Only key_hash and the display hint change; activations and devices are untouched because
    renew/status/deactivate authenticate with device proof + activation id, not the license key.
    """
    key = security.generate_license_key()
    prefix, last4 = security.key_parts(key)
    with db.tx(conn):
        lic = _get(conn, public_id)
        if lic["status"] == "revoked":
            raise AdminError("license is revoked; its key cannot be regenerated (issue a new license)")
        conn.execute("UPDATE licenses SET key_hash=?, key_prefix=?, key_last4=? WHERE id=?",
                     (security.hash_key(settings.license_key_pepper, key), prefix, last4, lic["id"]))
        audit.log(conn, actor, "license.key_regenerated", "license", public_id, now,
                  {"old_key_ref": f"{lic['key_prefix']}…{lic['key_last4']}", "key_ref": f"{prefix}…{last4}"})
    return {"public_id": public_id, "key": key}


def register_payment(conn, public_id, amount_text, currency, reference, period, verified_by, now, actor="admin"):
    """Record an admin-verified payment and extend expires_at. Returns the new expiry."""
    if period not in PERIOD_SECONDS:
        raise AdminError("period must be monthly or annual")
    with db.tx(conn):
        lic = _get(conn, public_id)
        if lic["status"] == "revoked":
            raise AdminError("license is revoked")
        base = max(int(now), lic["expires_at"])
        new_exp = base + PERIOD_SECONDS[period]
        conn.execute("INSERT INTO payments(license_id, amount_text, currency, reference, period, verified_by,"
                     " created_at) VALUES(?,?,?,?,?,?,?)",
                     (lic["id"], amount_text, currency, reference, period, verified_by, int(now)))
        conn.execute("UPDATE licenses SET expires_at=?, period=? WHERE id=?", (new_exp, period, lic["id"]))
        audit.log(conn, actor, "payment.register", "license", public_id, now,
                  {"amount": amount_text, "currency": currency, "reference": reference, "period": period,
                   "old_expires_at": lic["expires_at"], "new_expires_at": new_exp})
    return new_exp


def release_activation(conn, activation_public_id, now, actor="admin"):
    with db.tx(conn):
        act = conn.execute("SELECT * FROM activations WHERE public_id=?", (activation_public_id,)).fetchone()
        if act is None:
            raise AdminError(f"activation not found: {activation_public_id}")
        conn.execute("UPDATE activations SET status='deactivated', deactivated_at=? WHERE id=?", (int(now), act["id"]))
        audit.log(conn, actor, "activation.released", "activation", activation_public_id, now,
                  {"previous_status": act["status"]})


def upsert_plan(conn, code, name, max_devices, features_json, now, actor="admin"):
    if max_devices < 1:
        raise AdminError("max-devices must be >= 1")
    with db.tx(conn):
        conn.execute("INSERT INTO plans(code, name, max_devices, features_json) VALUES(?,?,?,?) "
                     "ON CONFLICT(code) DO UPDATE SET name=excluded.name, max_devices=excluded.max_devices, "
                     "features_json=excluded.features_json", (code, name, max_devices, features_json))
        audit.log(conn, actor, "plan.set", "plan", code, now, {"max_devices": max_devices})


ANON_NAME = "Cliente anonimizado"


def anonymous_email(customer_id) -> str:
    """Placeholder address of an anonymized customer.

    The domain has no dot, so it can never pass the signup/webhook email check: no real person can ever collide with
    it, and the pattern doubles as the "already anonymized" marker (no schema change needed).
    """
    return f"anon-{int(customer_id)}@invalid"


def anonymize_customer(conn, customer_id, now, actor="admin") -> dict:
    """Honour a data-deletion request: strip the personal data of a customer, keep the financial records.

    One transaction. Name/email become placeholders (also in polar_orders), every non-revoked license is revoked, its
    activations are released and lose their device label, pending claim keys are wiped, and the name stored in the
    customer's `customer.add` audit rows is scrubbed. Payments (amount/date/reference/period) are kept for accounting.
    Idempotent: a second call changes nothing and reports `already_anonymized`.
    A new signup/purchase with the old email afterwards creates a brand-new customer (the old email is gone).
    """
    placeholder = anonymous_email(customer_id)
    with db.tx(conn):
        cust = conn.execute("SELECT * FROM customers WHERE id=?", (customer_id,)).fetchone()
        if cust is None:
            raise AdminError(f"customer not found: {customer_id}")
        if cust["email"] == placeholder:
            return {"status": "already_anonymized", "revoked_licenses": 0, "released_activations": 0}
        lics = conn.execute("SELECT id, public_id, status FROM licenses WHERE customer_id=?", (customer_id,)).fetchall()
        revoked = 0
        for lic in lics:
            if lic["status"] != "revoked":
                conn.execute("UPDATE licenses SET status='revoked' WHERE id=?", (lic["id"],))
                audit.log(conn, actor, "license.revoke", "license", lic["public_id"], now,
                          {"from": lic["status"], "reason": "customer_anonymized"})
                revoked += 1
        released = 0
        for lic in lics:
            released += conn.execute(
                "UPDATE activations SET status='deactivated', deactivated_at=? WHERE license_id=? AND status='active'",
                (int(now), lic["id"])).rowcount
            conn.execute("UPDATE activations SET label=NULL WHERE license_id=?", (lic["id"],))
            conn.execute("UPDATE checkout_claims SET key_enc=NULL WHERE order_id IN "
                         "(SELECT order_id FROM polar_orders WHERE license_id=?)", (lic["id"],))
            conn.execute("UPDATE polar_orders SET customer_email=? WHERE license_id=?", (placeholder, lic["id"]))
        conn.execute("UPDATE audit_log SET detail_json='{}' WHERE entity='customer' AND entity_id=? AND action='customer.add'",
                     (str(customer_id),))
        conn.execute("UPDATE customers SET name=?, email=? WHERE id=?", (ANON_NAME, placeholder, customer_id))
        audit.log(conn, actor, "customer.anonymized", "customer", customer_id, now,
                  {"revoked_licenses": revoked, "released_activations": released})
    return {"status": "anonymized", "revoked_licenses": revoked, "released_activations": released}
