"""Free plan signup: one free license per email, key shown once."""
from __future__ import annotations

import hashlib

from . import audit, db, downloads, licenses
from .errors import ApiError
from .polar import normalize_email


def free_signup(conn, settings, limiter, now: int, ip: str, email_raw: str, honeypot: str | None) -> dict:
    if honeypot:  # bots fill hidden fields; answer like success, issue nothing
        return {"status": "ok"}
    limiter.hit("signup-ip", ip, now, settings.free_signup_ip_per_hour, 3600)
    email = normalize_email(email_raw)
    if email is None:
        raise ApiError("bad_request", "correo no válido")
    limiter.hit("signup-email", hashlib.sha256(email.encode()).hexdigest(), now, settings.free_signup_email_per_hour, 3600)
    with db.tx(conn):
        cust = conn.execute("SELECT id FROM customers WHERE lower(email)=? ORDER BY id LIMIT 1", (email,)).fetchone()
        if conn.execute("SELECT 1 FROM licenses l JOIN customers c ON c.id=l.customer_id "
                        "WHERE lower(c.email)=? AND l.plan_code=? LIMIT 1",
                        (email, licenses.FREE_PLAN_CODE)).fetchone():
            raise ApiError("already_registered",
                           "este correo ya tiene una licencia gratuita; escribe a soporte si necesitas recuperarla")
        if cust is None:
            cid = conn.execute("INSERT INTO customers(name, email, created_at) VALUES(?,?,?)",
                               (email.split("@")[0][:120], email, int(now))).lastrowid
        else:
            cid = cust["id"]
        lic = licenses.insert_license(conn, settings, cid, licenses.FREE_PLAN_CODE, "annual",
                                      now + licenses.FREE_LICENSE_SECONDS, now, actor="web")
        audit.log(conn, "web", "free.signup", "license", lic["public_id"], now, {})
    return {"status": "ok", "license_key": lic["key"], "plan": licenses.FREE_PLAN_CODE,
            "expires_at": int(now) + licenses.FREE_LICENSE_SECONDS,
            "download_url": downloads.download_url(settings, now, "free")}
