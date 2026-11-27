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


def issue_license(conn, settings, customer_id, plan_code, period, expires_at, now, actor="admin") -> dict:
    """Create a license. The plaintext key is returned once and never stored."""
    import uuid
    key = security.generate_license_key()
    public_id = "lic_" + uuid.uuid4().hex[:16]
    prefix, last4 = security.key_parts(key)
    with db.tx(conn):
        cur = conn.execute(
            "INSERT INTO licenses(public_id, customer_id, plan_code, key_hash, key_prefix, key_last4, status,"
            " period, expires_at, created_at) VALUES(?,?,?,?,?,?, 'active', ?,?,?)",
            (public_id, customer_id, plan_code, security.hash_key(settings.license_key_pepper, key),
             prefix, last4, period, int(expires_at), int(now)))
        audit.log(conn, actor, "license.issue", "license", public_id, now,
                  {"plan": plan_code, "period": period, "expires_at": int(expires_at), "key_ref": f"{prefix}…{last4}"})
    return {"id": cur.lastrowid, "public_id": public_id, "key": key}
