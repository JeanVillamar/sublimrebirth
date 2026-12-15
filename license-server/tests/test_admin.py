import io
import json
import re

import pytest

from app import admin, db
from tests.conftest import T0
from tests.helpers import Device


@pytest.fixture
def run(settings, clock):
    def _run(*argv, expect=0):
        out, err = io.StringIO(), io.StringIO()
        code = admin.main(list(argv), settings=settings, now=clock(), out=out, err=err)
        assert code == expect, (code, out.getvalue(), err.getvalue())
        return out.getvalue() if expect == 0 else err.getvalue()
    return _run


@pytest.fixture
def adb(settings):
    c = db.connect(settings.database_path)
    db.migrate(c)
    yield c
    c.close()


def issue_one(run, plan="individual", expires="+30d", period="monthly"):
    run("customers", "add", "--name", "Ana", "--email", "ana@example.com")
    out = run("licenses", "issue", "--customer", "1", "--plan", plan, "--period", period, "--expires", expires)
    key = re.search(r"SUBF(-[0-9A-Z]{4}){4}", out).group(0)
    pid = re.search(r"lic_[0-9a-f]{16}", out).group(0)
    return key, pid, out


def test_customers_add_and_list(run):
    run("customers", "add", "--name", "Ana", "--email", "ana@example.com")
    out = run("customers", "list")
    assert "Ana" in out and "ana@example.com" in out


def test_issue_prints_key_once_and_never_again(run, adb):
    key, pid, out = issue_one(run)
    assert "shown only once" in out
    for cmd in (("licenses", "show", pid), ("licenses", "list"), ("audit", "tail", "-n", "50")):
        text = run(*cmd)
        assert key not in text and key.replace("-", "") not in text
    assert pid in run("licenses", "list") and key[-4:] in run("licenses", "show", pid)
    dump = json.dumps([tuple(r) for r in adb.execute("SELECT * FROM licenses")])
    assert key not in dump


def test_issue_validates_plan_period_and_customer(run):
    run("customers", "add", "--name", "Ana", "--email", "a@x.com")
    run("licenses", "issue", "--customer", "1", "--plan", "nope", "--period", "monthly", "--expires", "+30d", expect=2)
    run("licenses", "issue", "--customer", "1", "--plan", "individual", "--period", "weekly", "--expires", "+30d", expect=2)
    run("licenses", "issue", "--customer", "99", "--plan", "individual", "--period", "monthly", "--expires", "+30d", expect=2)
    run("licenses", "issue", "--customer", "1", "--plan", "individual", "--period", "monthly", "--expires", "garbage", expect=2)


def test_expires_date_format(run, adb):
    key, pid, _ = issue_one(run, expires="2030-01-31")
    exp = adb.execute("SELECT expires_at FROM licenses WHERE public_id=?", (pid,)).fetchone()[0]
    assert exp == 1896134399  # 2030-01-31 23:59:59 UTC


def test_payment_extends_active_license_from_current_expiry(run, adb):
    key, pid, _ = issue_one(run)
    out = run("payments", "register", "--license", pid, "--amount", "30.00", "--currency", "USD",
              "--reference", "TRX-1", "--period", "monthly", "--verified-by", "jean")
    exp = adb.execute("SELECT expires_at FROM licenses WHERE public_id=?", (pid,)).fetchone()[0]
    assert exp == T0 + 60 * 86400 and "expires_at" in out
    p = adb.execute("SELECT * FROM payments").fetchone()
    assert (p["amount_text"], p["currency"], p["reference"], p["period"], p["verified_by"]) == \
        ("30.00", "USD", "TRX-1", "monthly", "jean")
    assert adb.execute("SELECT COUNT(*) FROM audit_log WHERE action='payment.register'").fetchone()[0] == 1


def test_payment_on_expired_license_restarts_from_now_annual(run, adb, clock):
    key, pid, _ = issue_one(run, expires="+1d")
    clock.advance(10 * 86400)
    run("payments", "register", "--license", pid, "--amount", "300", "--currency", "USD",
        "--period", "annual", "--verified-by", "jean")
    exp = adb.execute("SELECT expires_at, period FROM licenses WHERE public_id=?", (pid,)).fetchone()
    assert exp["expires_at"] == clock() + 365 * 86400 and exp["period"] == "annual"


def test_suspend_resume_revoke_and_audit(run, adb):
    key, pid, _ = issue_one(run)
    st = lambda: adb.execute("SELECT status FROM licenses WHERE public_id=?", (pid,)).fetchone()[0]
    run("licenses", "suspend", pid); assert st() == "suspended"
    run("licenses", "resume", pid); assert st() == "active"
    run("licenses", "revoke", pid); assert st() == "revoked"
    run("licenses", "resume", pid, expect=2)  # revocation is terminal
    assert st() == "revoked"
    actions = [r[0] for r in adb.execute("SELECT action FROM audit_log ORDER BY id")]
    assert {"license.suspend", "license.resume", "license.revoke"} <= set(actions)


def test_activation_list_and_release_frees_seat(run, client, adb, clock, settings):
    key, pid, _ = issue_one(run)
    d1 = Device("PC-1")
    act = d1.activate(client, key, clock()).json()["activation_id"]
    out = run("activations", "list", "--license", pid)
    assert act in out and "PC-1" in out and "active" in out
    assert Device("PC-2").activate(client, key, clock()).status_code == 409
    run("activations", "release", act)
    assert Device("PC-2").activate(client, key, clock()).status_code == 200
    # released device cannot renew
    r = d1.request(client, "POST", "/v1/renew", {"activation_id": act}, clock())
    assert r.json()["error"]["code"] == "activation_not_found"
    assert adb.execute("SELECT COUNT(*) FROM audit_log WHERE action='activation.released'").fetchone()[0] == 1
    run("activations", "release", "act_missing", expect=2)


def test_keys_generate_list_retire(run, settings):
    out = run("keys", "generate")
    kid = re.search(r"k[0-9a-f]{8}", out).group(0)
    assert kid in run("keys", "list") and "active" in run("keys", "list")
    run("keys", "retire", kid)
    assert "retired" in run("keys", "list")
    run("keys", "retire", "kdeadbeef", expect=2)
    assert "PRIVATE" not in run("keys", "list").upper()


def test_plans_list_and_set(run, adb):
    assert "workshop" in run("plans", "list")
    run("plans", "set", "--code", "studio", "--name", "Estudio", "--max-devices", "10")
    assert adb.execute("SELECT max_devices FROM plans WHERE code='studio'").fetchone()[0] == 10
    run("plans", "set", "--code", "studio", "--name", "Estudio", "--max-devices", "12")
    assert adb.execute("SELECT max_devices FROM plans WHERE code='studio'").fetchone()[0] == 12
    run("plans", "set", "--code", "x", "--name", "X", "--max-devices", "0", expect=2)


def test_audit_tail_limits_rows(run):
    issue_one(run)
    out = run("audit", "tail", "-n", "1")
    assert len([l for l in out.splitlines() if l.strip()]) == 1


# ---- regenerate key ---------------------------------------------------------------------------------------
def test_regenerate_key_rotates_without_breaking_activated_devices(run, client, adb, clock):
    key, pid, _ = issue_one(run, plan="workshop")
    d1 = Device("PC-1")
    act = d1.activate(client, key, clock()).json()["activation_id"]
    before = dict(adb.execute("SELECT * FROM licenses WHERE public_id=?", (pid,)).fetchone())

    out = run("licenses", "regenerate-key", pid)
    new = re.search(r"SUBF(-[0-9A-Z]{4}){4}", out).group(0)
    assert new != key and "shown only once" in out

    after = dict(adb.execute("SELECT * FROM licenses WHERE public_id=?", (pid,)).fetchone())
    changed = {k for k in before if before[k] != after[k]}
    assert changed <= {"key_hash", "key_prefix", "key_last4"} and "key_hash" in changed
    # old key is now unknown; the new one activates a second seat; the device limit still applies
    r = Device("PC-X").activate(client, key, clock())
    assert r.status_code == 404 and r.json()["error"]["code"] == "invalid_license"
    assert Device("PC-2").activate(client, new, clock()).status_code == 200
    assert Device("PC-3").activate(client, new, clock()).status_code == 200
    assert Device("PC-4").activate(client, new, clock()).status_code == 409
    # the already-activated device keeps renewing / reading status / deactivating without any key
    assert d1.request(client, "POST", "/v1/renew", {"activation_id": act}, clock()).status_code == 200
    assert adb.execute("SELECT status FROM activations WHERE public_id=?", (act,)).fetchone()[0] == "active"

    a = adb.execute("SELECT * FROM audit_log WHERE action='license.key_regenerated'").fetchone()
    assert a["actor"] == "admin:cli" and a["entity_id"] == pid
    dump = json.dumps({t: [tuple(x) for x in adb.execute(f"SELECT * FROM {t}")] for t in ("licenses", "audit_log")})
    for secret in (key, new):
        assert secret not in dump and secret.replace("-", "") not in dump
    assert new not in run("licenses", "show", pid) and new[-4:] in run("licenses", "show", pid)
    assert new not in run("licenses", "list")


def test_regenerate_key_refuses_revoked_and_unknown(run, adb):
    key, pid, _ = issue_one(run)
    run("licenses", "revoke", pid)
    err = run("licenses", "regenerate-key", pid, expect=2)
    assert "revoked" in err
    assert adb.execute("SELECT COUNT(*) FROM audit_log WHERE action='license.key_regenerated'").fetchone()[0] == 0
    run("licenses", "regenerate-key", "lic_nope", expect=2)


def test_plans_set_rejects_non_object_features(run):
    run("plans", "set", "--code", "bad", "--name", "Bad", "--max-devices", "1", "--features", "[]", expect=2)
