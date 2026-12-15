"""Private admin CLI: `python -m app.admin <group> <command>`. No HTTP admin surface exists."""
from __future__ import annotations

import argparse
import calendar
import getpass
import json
import re
import sys
import time

from . import db, licenses, signing
from .config import ConfigError, Settings
from .licenses import AdminError

ACTOR = "admin:cli"


def parse_expires(text: str, now: int) -> int:
    m = re.fullmatch(r"\+(\d+)d", text)
    if m:
        return now + int(m.group(1)) * 86400
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", text)
    if m:
        try:
            return calendar.timegm((int(m[1]), int(m[2]), int(m[3]), 23, 59, 59))
        except (ValueError, OverflowError):
            pass
    raise AdminError("--expires must be YYYY-MM-DD or +Nd")


def fmt_ts(ts) -> str:
    return "-" if ts is None else time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(ts)) + "Z"


def masked(lic) -> str:
    return f"{lic['key_prefix']}-****-****-****-{lic['key_last4']}"


def build_parser():
    p = argparse.ArgumentParser(prog="admin")
    g = p.add_subparsers(dest="group", required=True)

    c = g.add_parser("customers").add_subparsers(dest="cmd", required=True)
    a = c.add_parser("add"); a.add_argument("--name", required=True); a.add_argument("--email", required=True)
    c.add_parser("list")
    c.add_parser("anonymize", help="irreversible: replace personal data, revoke licenses, keep payments") \
        .add_argument("customer", type=int)

    lg = g.add_parser("licenses").add_subparsers(dest="cmd", required=True)
    i = lg.add_parser("issue")
    i.add_argument("--customer", type=int, required=True)
    i.add_argument("--plan", required=True)
    i.add_argument("--period", required=True)
    i.add_argument("--expires", help="YYYY-MM-DD or +Nd (optional for the free plan: defaults to 10 years)")
    lg.add_parser("list")
    lg.add_parser("show").add_argument("license")
    lg.add_parser("regenerate-key").add_argument("license")
    for name in ("suspend", "resume", "revoke"):
        lg.add_parser(name).add_argument("license")

    pg = g.add_parser("payments").add_subparsers(dest="cmd", required=True)
    r = pg.add_parser("register")
    r.add_argument("--license", required=True)
    r.add_argument("--amount", required=True, help="free text, e.g. 30.00")
    r.add_argument("--currency", required=True)
    r.add_argument("--reference", default=None)
    r.add_argument("--period", required=True)
    r.add_argument("--verified-by", required=True)

    ag = g.add_parser("activations").add_subparsers(dest="cmd", required=True)
    al = ag.add_parser("list"); al.add_argument("--license", default=None)
    ag.add_parser("release").add_argument("activation")

    kg = g.add_parser("keys").add_subparsers(dest="cmd", required=True)
    kg.add_parser("generate"); kg.add_parser("list")
    kg.add_parser("retire").add_argument("kid")

    pl = g.add_parser("plans").add_subparsers(dest="cmd", required=True)
    pl.add_parser("list")
    s = pl.add_parser("set")
    s.add_argument("--code", required=True); s.add_argument("--name", required=True)
    s.add_argument("--max-devices", type=int, required=True); s.add_argument("--features", default='{"panel":true}')

    au = g.add_parser("audit").add_subparsers(dest="cmd", required=True)
    t = au.add_parser("tail"); t.add_argument("-n", type=int, default=20)

    g.add_parser("admin-password-hash", help="read a password twice and print its scrypt hash (nothing else)")

    bk = g.add_parser("backup")
    bk.add_argument("--dir", default="/backups")
    return p


def password_hash_command(out, err, getpass_fn=None) -> int:
    """Prompts go to the terminal (getpass), only the hash line goes to stdout so it can be redirected to a file."""
    from .admin_web import passwords
    getpass_fn = getpass_fn or getpass.getpass
    first = getpass_fn("Contraseña de administrador: ")
    if len(first) < passwords.MIN_LENGTH:
        print(f"error: la contraseña debe tener al menos {passwords.MIN_LENGTH} caracteres (min length)", file=err)
        return 2
    if first != getpass_fn("Repite la contraseña: "):
        print("error: las contraseñas no coinciden (passwords do not match)", file=err)
        return 2
    print(passwords.hash_password(first), file=out)
    return 0


def main(argv=None, settings=None, now=None, out=None, err=None, getpass_fn=None) -> int:
    out = out or sys.stdout
    err = err or sys.stderr
    try:
        args = build_parser().parse_args(argv)
    except SystemExit as e:  # argparse errors
        return 2 if e.code else 0
    if args.group == "admin-password-hash":
        return password_hash_command(out, err, getpass_fn)
    try:
        settings = settings or Settings.from_env()
    except ConfigError as e:
        print(f"config error: {e}", file=err)
        return 2
    now = int(time.time()) if now is None else int(now)
    conn = db.connect(settings.database_path)
    try:
        db.migrate(conn)
        dispatch(args, conn, settings, now, out)
        return 0
    except AdminError as e:
        print(f"error: {e}", file=err)
        return 2
    finally:
        conn.close()


def _w(out, *cols):
    print("  ".join(str(c) for c in cols), file=out)


def dispatch(args, conn, settings, now, out):
    g, cmd = args.group, getattr(args, "cmd", None)
    if g == "customers":
        if cmd == "add":
            cid = licenses.add_customer(conn, args.name, args.email, now, ACTOR)
            _w(out, "customer id:", cid)
        elif cmd == "anonymize":
            r = licenses.anonymize_customer(conn, args.customer, now, ACTOR)
            if r["status"] == "already_anonymized":
                _w(out, "customer", args.customer, "was already anonymized; nothing changed")
            else:
                _w(out, "customer", args.customer, "anonymized; licenses revoked:", r["revoked_licenses"],
                   "activations released:", r["released_activations"], "(payments kept)")
        else:
            for r in conn.execute("SELECT * FROM customers ORDER BY id"):
                _w(out, r["id"], r["name"], r["email"], fmt_ts(r["created_at"]))
    elif g == "licenses":
        licenses_cmd(args, cmd, conn, settings, now, out)
    elif g == "payments":
        exp = licenses.register_payment(conn, args.license, args.amount, args.currency, args.reference,
                                        args.period, args.verified_by, now, ACTOR)
        _w(out, "payment recorded; expires_at:", fmt_ts(exp))
    elif g == "activations":
        if cmd == "list":
            sql = ("SELECT a.*, l.public_id AS lic FROM activations a JOIN licenses l ON l.id=a.license_id "
                   + ("WHERE l.public_id=? " if args.license else "") + "ORDER BY a.id")
            for r in conn.execute(sql, (args.license,) if args.license else ()):
                _w(out, r["public_id"], r["lic"], r["status"], r["label"] or "-", r["device_id"][:8] + "…",
                   "last_renewed=" + fmt_ts(r["last_renewed_at"]))
        else:
            licenses.release_activation(conn, args.activation, now, ACTOR)
            _w(out, "released", args.activation)
    elif g == "keys":
        if cmd == "generate":
            with db.tx(conn):
                kid = signing.generate_key(conn, settings.signing_key_dir, now)
                licenses.audit.log(conn, ACTOR, "key.generate", "signing_key", kid, now)
            _w(out, "generated signing key:", kid, "(private key stored under SIGNING_KEY_DIR, never printed)")
        elif cmd == "list":
            for k in signing.list_public_keys(conn):
                _w(out, k["kid"], k["status"], k["public_key"])
        else:
            try:
                with db.tx(conn):
                    signing.retire_key(conn, args.kid)
                    licenses.audit.log(conn, ACTOR, "key.retire", "signing_key", args.kid, now)
            except signing.SigningError as e:
                raise AdminError(str(e)) from None
            _w(out, "retired", args.kid, "(public key stays published until its leases expire)")
    elif g == "plans":
        if cmd == "list":
            for p in conn.execute("SELECT * FROM plans ORDER BY code"):
                _w(out, p["code"], p["name"], "max_devices=" + str(p["max_devices"]), p["features_json"])
        else:
            try:
                parsed = json.loads(args.features)
            except ValueError:
                raise AdminError("--features must be JSON") from None
            if not isinstance(parsed, dict):
                raise AdminError("--features must be a JSON object")
            licenses.upsert_plan(conn, args.code, args.name, args.max_devices, args.features, now, ACTOR)
            _w(out, "plan saved:", args.code)
    elif g == "audit":
        rows = conn.execute("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", (max(1, args.n),)).fetchall()
        for r in reversed(rows):
            _w(out, fmt_ts(r["ts"]), r["actor"], r["action"], r["entity"] + ":" + r["entity_id"], r["detail_json"])
    elif g == "backup":
        from . import backup
        path = backup.create_backup(settings.database_path, args.dir, now)
        _w(out, "backup written:", path)


def licenses_cmd(args, cmd, conn, settings, now, out):
    if cmd == "issue":
        if args.period not in licenses.PERIOD_SECONDS:
            raise AdminError("--period must be monthly or annual")
        if conn.execute("SELECT 1 FROM plans WHERE code=?", (args.plan,)).fetchone() is None:
            raise AdminError(f"unknown plan: {args.plan}")
        if conn.execute("SELECT 1 FROM customers WHERE id=?", (args.customer,)).fetchone() is None:
            raise AdminError(f"unknown customer: {args.customer}")
        if args.expires is None and args.plan == licenses.FREE_PLAN_CODE:
            exp = now + licenses.FREE_LICENSE_SECONDS
        elif args.expires is None:
            raise AdminError("--expires is required (only the free plan defaults)")
        else:
            exp = parse_expires(args.expires, now)
        r = licenses.issue_license(conn, settings, args.customer, args.plan, args.period, exp, now, ACTOR)
        _w(out, "license:", r["public_id"], "expires_at:", fmt_ts(exp))
        _w(out, "LICENSE KEY (shown only once, store it now):", r["key"])
    elif cmd == "regenerate-key":
        r = licenses.regenerate_key(conn, settings, args.license, now, ACTOR)
        _w(out, "license:", r["public_id"], "key regenerated; the old key no longer works (activated PCs keep working)")
        _w(out, "NEW LICENSE KEY (shown only once, store it now):", r["key"])
    elif cmd in ("list", "show"):
        sql = ("SELECT l.*, c.name AS cname, (SELECT COUNT(*) FROM activations a WHERE a.license_id=l.id "
               "AND a.status='active') AS used, p.max_devices FROM licenses l JOIN customers c ON c.id=l.customer_id "
               "JOIN plans p ON p.code=l.plan_code ")
        rows = (conn.execute(sql + "WHERE l.public_id=?", (args.license,)).fetchall() if cmd == "show"
                else conn.execute(sql + "ORDER BY l.id").fetchall())
        if cmd == "show" and not rows:
            raise AdminError(f"license not found: {args.license}")
        for r in rows:
            _w(out, r["public_id"], masked(r), r["cname"], r["plan_code"], r["status"],
               f"devices={r['used']}/{r['max_devices']}", "expires=" + fmt_ts(r["expires_at"]), r["period"])
    else:
        new = {"suspend": "suspended", "resume": "active", "revoke": "revoked"}[cmd]
        licenses.set_status(conn, args.license, new, now, ACTOR)
        _w(out, f"license {args.license} -> {new} (takes effect on the device's next renew)")


if __name__ == "__main__":
    sys.exit(main())
