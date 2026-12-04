"""Read-only query helpers for the admin web UI. Never selects key_hash."""
from __future__ import annotations

PAGE_SIZE = 25
AUDIT_PAGE_SIZE = 50
EXPIRING_DAYS = 14
STATUS_FILTERS = ("active", "suspended", "revoked", "expired")

_LICENSE_COLS = ("l.id, l.public_id, l.customer_id, l.plan_code, l.key_prefix, l.key_last4, l.status, l.period,"
                 " l.expires_at, l.created_at, c.name AS customer_name, c.email AS customer_email,"
                 " p.name AS plan_name, p.max_devices,"
                 " (SELECT COUNT(*) FROM activations a WHERE a.license_id=l.id AND a.status='active') AS devices_used")
_LICENSE_FROM = (" FROM licenses l JOIN customers c ON c.id=l.customer_id JOIN plans p ON p.code=l.plan_code")


def page_number(raw) -> int:
    try:
        return max(1, min(int(raw), 100000))
    except (TypeError, ValueError):
        return 1


def counts(conn, now: int) -> dict:
    row = conn.execute(
        "SELECT SUM(status='active' AND expires_at>?) AS active, SUM(status='suspended') AS suspended,"
        " SUM(status='revoked') AS revoked, SUM(status='active' AND expires_at<=?) AS expired FROM licenses",
        (now, now)).fetchone()
    return {k: int(row[k] or 0) for k in STATUS_FILTERS}


def expiring_soon(conn, now: int, days: int = EXPIRING_DAYS):
    return conn.execute(
        "SELECT " + _LICENSE_COLS + _LICENSE_FROM + " WHERE l.status='active' AND l.expires_at>? AND l.expires_at<=?"
        " ORDER BY l.expires_at", (now, now + days * 86400)).fetchall()


def recent_audit(conn, n: int = 10):
    return conn.execute("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", (n,)).fetchall()


def audit_page(conn, page: int):
    total = conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0]
    rows = conn.execute("SELECT * FROM audit_log ORDER BY id DESC LIMIT ? OFFSET ?",
                        (AUDIT_PAGE_SIZE, (page - 1) * AUDIT_PAGE_SIZE)).fetchall()
    return rows, total


def customers(conn):
    return conn.execute(
        "SELECT c.*, (SELECT COUNT(*) FROM licenses l WHERE l.customer_id=c.id) AS license_count"
        " FROM customers c ORDER BY c.name COLLATE NOCASE, c.id").fetchall()


def customer(conn, customer_id: int):
    return conn.execute("SELECT * FROM customers WHERE id=?", (customer_id,)).fetchone()


def customer_licenses(conn, customer_id: int):
    return conn.execute("SELECT " + _LICENSE_COLS + _LICENSE_FROM + " WHERE l.customer_id=? ORDER BY l.id DESC",
                        (customer_id,)).fetchall()


def _like(text: str) -> str:
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def licenses_page(conn, now: int, status: str, q: str, page: int):
    where, args = [], []
    if status == "active":
        where.append("l.status='active' AND l.expires_at>?"); args.append(now)
    elif status == "expired":
        where.append("l.status='active' AND l.expires_at<=?"); args.append(now)
    elif status in ("suspended", "revoked"):
        where.append("l.status=?"); args.append(status)
    q = (q or "").strip()[:80]
    if q:
        pat = _like(q)
        where.append("(c.name LIKE ? ESCAPE '\\' OR c.email LIKE ? ESCAPE '\\' OR l.public_id LIKE ? ESCAPE '\\'"
                     " OR l.key_last4 LIKE ? ESCAPE '\\' OR l.key_prefix LIKE ? ESCAPE '\\')")
        args += [pat] * 5
    clause = (" WHERE " + " AND ".join(where)) if where else ""
    total = conn.execute("SELECT COUNT(*)" + _LICENSE_FROM + clause, args).fetchone()[0]
    rows = conn.execute("SELECT " + _LICENSE_COLS + _LICENSE_FROM + clause + " ORDER BY l.id DESC LIMIT ? OFFSET ?",
                        args + [PAGE_SIZE, (page - 1) * PAGE_SIZE]).fetchall()
    return rows, total


def license_detail(conn, public_id: str):
    return conn.execute("SELECT " + _LICENSE_COLS + _LICENSE_FROM + " WHERE l.public_id=?", (public_id,)).fetchone()


def license_activations(conn, license_id: int):
    return conn.execute("SELECT public_id, label, app_version, status, created_at, last_renewed_at, deactivated_at,"
                        " substr(device_id,1,8) AS device_short FROM activations WHERE license_id=?"
                        " ORDER BY (status='active') DESC, id DESC", (license_id,)).fetchall()


def license_payments(conn, license_id: int):
    return conn.execute("SELECT * FROM payments WHERE license_id=? ORDER BY id DESC", (license_id,)).fetchall()


def plans(conn):
    return conn.execute("SELECT * FROM plans ORDER BY code").fetchall()


def activation(conn, activation_public_id: str):
    return conn.execute("SELECT a.public_id, a.label, a.status, l.public_id AS license_public_id"
                        " FROM activations a JOIN licenses l ON l.id=a.license_id WHERE a.public_id=?",
                        (activation_public_id,)).fetchone()


def total_pages(total: int, size: int) -> int:
    return max(1, -(-total // size))
