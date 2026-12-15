import json
import logging
import re

import pytest

from app import licenses, security
from tests.conftest import ADMIN_LOGIN, PEPPER, T0

ACTOR = "admin-web:" + ADMIN_LOGIN
KEY_RE = re.compile(r"SUBF(-[0-9A-HJKMNP-TV-Z]{4}){4}")
DAY = 86400


@pytest.fixture
def logged(web):
    assert web.login().status_code == 303
    return web


@pytest.fixture
def db_(web_app):
    c = web_app.state.connect()
    yield c
    c.close()


@pytest.fixture
def lic(db_, web_settings):
    cid = licenses.add_customer(db_, "Ana Pérez", "ana@example.com", T0)
    r = licenses.issue_license(db_, web_settings, cid, "individual", "monthly", T0 + 10 * DAY, T0)
    return {"cid": cid, "pid": r["public_id"], "key": r["key"], "id": r["id"]}


def last_audit(db_, action=None):
    q = "SELECT * FROM audit_log" + (" WHERE action=?" if action else "") + " ORDER BY id DESC LIMIT 1"
    return db_.execute(q, (action,) if action else ()).fetchone()


def status_of(db_, pid):
    return db_.execute("SELECT status FROM licenses WHERE public_id=?", (pid,)).fetchone()[0]


# ---- every POST needs a session and a CSRF token --------------------------------------------------------
POSTS = [("/customers/new", {"name": "N", "email": "n@x.com"}),
         ("/licenses/new", {"customer_id": "1", "plan": "individual", "period": "monthly", "token": "t"}),
         ("/licenses/{pid}/payment", {"amount": "10", "currency": "USD", "period": "monthly"}),
         ("/licenses/{pid}/suspend", {}), ("/licenses/{pid}/reactivate", {}),
         ("/licenses/{pid}/revoke", {"understand": "on"}), ("/activations/act_1/release", {}),
         ("/licenses/{pid}/regenerate-key", {"understand": "on", "token": "t"}),
         ("/customers/{cid}/anonymize", {"understand": "on"})]


@pytest.mark.parametrize("url,data", POSTS)
def test_post_without_csrf_is_403_and_changes_nothing(logged, db_, lic, url, data):
    before = db_.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0]
    assert logged.post(url.format(pid=lic["pid"], cid=lic["cid"]), data=data).status_code == 403
    assert logged.post(url.format(pid=lic["pid"], cid=lic["cid"]), data={**data, "csrf_token": "bad"}).status_code == 403
    assert db_.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0] == before


@pytest.mark.parametrize("url,data", POSTS)
def test_post_without_session_redirects_to_login(web, lic, url, data):
    r = web.post(url.format(pid=lic["pid"], cid=lic["cid"]), data=data)
    assert r.status_code == 303 and r.headers["location"] == "/login"


# ---- customers ------------------------------------------------------------------------------------------
def test_add_customer(logged, db_):
    assert logged.get("/customers/new").status_code == 200
    r = logged.post_form("/customers/new", {"name": "Luis Gómez", "email": "luis@example.com"}, "/customers/new")
    assert r.status_code == 303
    row = db_.execute("SELECT * FROM customers WHERE email='luis@example.com'").fetchone()
    assert row["name"] == "Luis Gómez" and r.headers["location"] == f"/customers/{row['id']}?msg=customer_added"
    a = last_audit(db_, "customer.add")
    assert a["actor"] == ACTOR and a["entity_id"] == str(row["id"])
    assert "Cliente agregado correctamente" in logged.get(r.headers["location"]).text


def test_add_customer_validation_keeps_input(logged, db_):
    r = logged.post_form("/customers/new", {"name": "  ", "email": "not-an-email"}, "/customers/new")
    assert r.status_code == 422 and "not-an-email" in r.text and "correo" in r.text.lower()
    r = logged.post_form("/customers/new", {"name": "Marta", "email": "bad"}, "/customers/new")
    assert 'value="Marta"' in r.text
    assert db_.execute("SELECT COUNT(*) FROM customers").fetchone()[0] == 0


# ---- issue license: key shown exactly once --------------------------------------------------------------
def issue_form(logged, customer, **over):
    page = logged.get(f"/licenses/new?customer={customer}")
    token = re.search(r'name="token" value="([^"]+)"', page.text).group(1)
    data = {"customer_id": str(customer), "plan": "individual", "period": "monthly", "expires": "", "token": token}
    data.update(over)
    return data, token


def test_issue_license_shows_key_once_and_never_stores_it(logged, db_, lic, caplog):
    caplog.set_level(logging.DEBUG)
    data, token = issue_form(logged, lic["cid"])
    csrf = logged.csrf("/licenses/new")
    r = logged.post("/licenses/new", data={**data, "csrf_token": csrf})
    assert r.status_code == 200
    key = KEY_RE.search(r.text).group(0)
    assert "una sola vez" in r.text and "data-copy-target" in r.text and "no-store" in r.headers["cache-control"]
    row = db_.execute("SELECT * FROM licenses ORDER BY id DESC LIMIT 1").fetchone()
    assert row["key_hash"] == security.hash_key(PEPPER, key) and row["status"] == "active"
    assert row["expires_at"] == T0 + 30 * DAY and row["plan_code"] == "individual"
    a = last_audit(db_, "license.issue")
    assert a["actor"] == ACTOR and row["public_id"] == a["entity_id"]
    # the plaintext key lives nowhere: not in any table, not in logs, not on any later page
    dump = json.dumps({t: [tuple(x) for x in db_.execute(f"SELECT * FROM {t}")]
                       for t in ("licenses", "audit_log", "customers", "payments", "activations")})
    assert key not in dump and key.replace("-", "") not in dump
    assert key not in caplog.text
    for url in ("/", "/licenses", f"/licenses/{row['public_id']}", "/audit", "/licenses/new"):
        assert key not in logged.get(url).text
    # refreshing (re-POST of the same form) neither re-shows the key nor issues another license
    again = logged.post("/licenses/new", data={**data, "csrf_token": csrf})
    assert again.status_code == 303 and "duplicate_issue" in again.headers["location"]
    assert key not in again.text and db_.execute("SELECT COUNT(*) FROM licenses").fetchone()[0] == 2
    assert logged.get("/licenses/issued").status_code == 404  # no GET route for the result page


def test_issue_license_with_explicit_date_and_annual(logged, db_, lic):
    data, _ = issue_form(logged, lic["cid"], period="annual", expires="2027-12-31", plan="workshop")
    r = logged.post("/licenses/new", data={**data, "csrf_token": logged.csrf("/licenses/new")})
    assert r.status_code == 200
    row = db_.execute("SELECT * FROM licenses ORDER BY id DESC LIMIT 1").fetchone()
    assert row["period"] == "annual" and row["plan_code"] == "workshop"
    assert time_str(row["expires_at"]) == "2027-12-31"


def time_str(ts):
    import time
    return time.strftime("%Y-%m-%d", time.gmtime(ts))


@pytest.mark.parametrize("over", [{"plan": "nope"}, {"period": "weekly"}, {"expires": "garbage"},
                                  {"expires": "2001-01-01"}, {"customer_id": "9999"}])
def test_issue_license_validation_rerenders_form_without_issuing(logged, db_, lic, over):
    data, token = issue_form(logged, lic["cid"])
    r = logged.post("/licenses/new", data={**data, **over, "csrf_token": logged.csrf("/licenses/new")})
    assert r.status_code == 422 and f'value="{token}"' in r.text and not KEY_RE.search(r.text)
    assert db_.execute("SELECT COUNT(*) FROM licenses").fetchone()[0] == 1


# ---- payments -------------------------------------------------------------------------------------------
def test_register_payment_extends_expiry_and_audits(logged, db_, lic):
    url = f"/licenses/{lic['pid']}/payment"
    assert logged.get(url).status_code == 200
    r = logged.post_form(url, {"amount": "30,50", "currency": "usd", "reference": "REF-1", "period": "monthly"}, url)
    assert r.status_code == 303 and r.headers["location"] == f"/licenses/{lic['pid']}?msg=payment_ok"
    exp = db_.execute("SELECT expires_at FROM licenses WHERE public_id=?", (lic["pid"],)).fetchone()[0]
    assert exp == T0 + 10 * DAY + 30 * DAY  # extends from the current expiry when still in the future
    p = db_.execute("SELECT * FROM payments").fetchone()
    assert (p["amount_text"], p["currency"], p["reference"], p["verified_by"]) == ("30.50", "USD", "REF-1", ADMIN_LOGIN)
    assert last_audit(db_, "payment.register")["actor"] == ACTOR
    assert "REF-1" in logged.get(f"/licenses/{lic['pid']}").text


@pytest.mark.parametrize("over", [{"amount": "abc"}, {"amount": ""}, {"currency": "x"}, {"period": "weekly"}])
def test_register_payment_validation_keeps_input(logged, db_, lic, over):
    url = f"/licenses/{lic['pid']}/payment"
    data = {"amount": "10", "currency": "USD", "reference": "KEEP-ME", "period": "monthly", **over}
    r = logged.post_form(url, data, url)
    assert r.status_code == 422 and "KEEP-ME" in r.text
    assert db_.execute("SELECT COUNT(*) FROM payments").fetchone()[0] == 0


def test_payment_on_revoked_license_is_refused_politely(logged, db_, lic):
    licenses.set_status(db_, lic["pid"], "revoked", T0)
    url = f"/licenses/{lic['pid']}/payment"
    r = logged.post_form(url, {"amount": "10", "currency": "USD", "period": "monthly"}, "/licenses/new")
    assert r.status_code in (303, 422) and db_.execute("SELECT COUNT(*) FROM payments").fetchone()[0] == 0


# ---- suspend / reactivate / revoke with confirmation ----------------------------------------------------
def test_suspend_and_reactivate_need_confirmation_and_audit(logged, db_, lic):
    base = f"/licenses/{lic['pid']}"
    page = logged.get(base + "/suspend")
    assert page.status_code == 200 and "Confirmar" in page.text and status_of(db_, lic["pid"]) == "active"
    r = logged.post_form(base + "/suspend", {}, base + "/suspend")
    assert r.status_code == 303 and status_of(db_, lic["pid"]) == "suspended"
    assert last_audit(db_, "license.suspend")["actor"] == ACTOR
    r = logged.post_form(base + "/reactivate", {}, base + "/reactivate")
    assert r.status_code == 303 and status_of(db_, lic["pid"]) == "active"
    assert last_audit(db_, "license.resume")["actor"] == ACTOR


def test_revoke_is_irreversible_and_requires_explicit_ack(logged, db_, lic):
    base = f"/licenses/{lic['pid']}/revoke"
    page = logged.get(base)
    assert "no se puede deshacer" in page.text.lower()
    r = logged.post_form(base, {}, base)  # no checkbox
    assert r.status_code == 422 and status_of(db_, lic["pid"]) == "active"
    r = logged.post_form(base, {"understand": "on"}, base)
    assert r.status_code == 303 and status_of(db_, lic["pid"]) == "revoked"
    assert last_audit(db_, "license.revoke")["actor"] == ACTOR
    for action in ("reactivate", "suspend", "revoke"):
        g = logged.get(f"/licenses/{lic['pid']}/{action}")
        assert g.status_code == 303  # nothing can be done to a revoked license


def test_invalid_transition_is_refused(logged, db_, lic):
    r = logged.post_form(f"/licenses/{lic['pid']}/reactivate", {}, "/licenses/new")
    assert r.status_code == 303 and status_of(db_, lic["pid"]) == "active"
    assert logged.get("/licenses/lic_nope/suspend").status_code == 404


# ---- release activation ---------------------------------------------------------------------------------
def test_release_activation(logged, db_, lic):
    db_.execute("INSERT INTO devices(id, public_key, created_at) VALUES('devabc', 'pk', ?)", (T0,))
    db_.execute("INSERT INTO activations(public_id, license_id, device_id, label, status, created_at)"
                " VALUES('act_9', ?, 'devabc', 'PC-Vieja', 'active', ?)", (lic["id"], T0))
    url = "/activations/act_9/release"
    page = logged.get(url)
    assert page.status_code == 200 and "PC-Vieja" in page.text
    r = logged.post_form(url, {}, url)
    assert r.status_code == 303 and r.headers["location"] == f"/licenses/{lic['pid']}?msg=released"
    assert db_.execute("SELECT status FROM activations WHERE public_id='act_9'").fetchone()[0] == "deactivated"
    assert last_audit(db_, "activation.released")["actor"] == ACTOR
    assert logged.get(url).status_code == 303  # already released
    assert logged.get("/activations/act_nope/release").status_code == 404


def test_request_bodies_are_never_logged(logged, caplog):
    caplog.set_level(logging.DEBUG)
    logged.post_form("/customers/new", {"name": "MARKER-NAME-123", "email": "marker@example.com"}, "/customers/new")
    logged.login("MARKER-PASSWORD-456")
    assert "MARKER" not in caplog.text


# ---- regenerate key -------------------------------------------------------------------------------------
def regen_form(logged, pid):
    page = logged.get(f"/licenses/{pid}/regenerate-key")
    assert page.status_code == 200
    token = re.search(r'name="token" value="([^"]+)"', page.text).group(1)
    return page, {"understand": "on", "token": token}


def test_regenerate_key_confirm_page_and_button(logged, lic):
    detail = logged.get(f"/licenses/{lic['pid']}")
    assert f"/licenses/{lic['pid']}/regenerate-key" in detail.text and "Regenerar clave" in detail.text
    page, _ = regen_form(logged, lic["pid"])
    assert "deja de funcionar" in page.text and 'name="understand"' in page.text and "csrf_token" in page.text
    assert lic["key"] not in page.text


def test_regenerate_key_shows_new_key_once_and_never_stores_it(logged, db_, lic, caplog):
    caplog.set_level(logging.DEBUG)
    _, data = regen_form(logged, lic["pid"])
    before = dict(db_.execute("SELECT * FROM licenses WHERE id=?", (lic["id"],)).fetchone())
    csrf = logged.csrf(f"/licenses/{lic['pid']}/regenerate-key")
    r = logged.post(f"/licenses/{lic['pid']}/regenerate-key", data={**data, "csrf_token": csrf})
    assert r.status_code == 200 and "no-store" in r.headers["cache-control"]
    key = KEY_RE.search(r.text).group(0)
    assert key != lic["key"] and "una sola vez" in r.text and "data-copy-target" in r.text
    row = db_.execute("SELECT * FROM licenses WHERE id=?", (lic["id"],)).fetchone()
    assert row["key_hash"] == security.hash_key(PEPPER, key) and before["key_hash"] != row["key_hash"]
    for col in ("plan_code", "expires_at", "status", "period", "customer_id", "created_at"):
        assert row[col] == before[col]
    a = last_audit(db_, "license.key_regenerated")
    assert a["actor"] == ACTOR and a["entity_id"] == lic["pid"]
    dump = json.dumps({t: [tuple(x) for x in db_.execute(f"SELECT * FROM {t}")]
                       for t in ("licenses", "audit_log", "customers", "payments", "activations")})
    for secret in (key, lic["key"]):
        assert secret not in dump and secret.replace("-", "") not in dump and secret not in caplog.text
    for url in ("/", "/licenses", f"/licenses/{lic['pid']}", "/audit", f"/licenses/{lic['pid']}/regenerate-key"):
        assert key not in logged.get(url).text
    # refresh / re-POST neither rotates twice nor re-shows the key
    again = logged.post(f"/licenses/{lic['pid']}/regenerate-key", data={**data, "csrf_token": csrf})
    assert again.status_code == 303 and "duplicate_regenerate" in again.headers["location"]
    assert key not in again.text
    assert db_.execute("SELECT key_hash FROM licenses WHERE id=?", (lic["id"],)).fetchone()[0] == row["key_hash"]
    assert db_.execute("SELECT COUNT(*) FROM audit_log WHERE action='license.key_regenerated'").fetchone()[0] == 1


def test_regenerate_key_requires_ack_and_keeps_token(logged, db_, lic):
    _, data = regen_form(logged, lic["pid"])
    url = f"/licenses/{lic['pid']}/regenerate-key"
    r = logged.post_form(url, {"token": data["token"]}, url)
    assert r.status_code == 422 and "Marca la casilla" in r.text and KEY_RE.search(r.text) is None
    assert db_.execute("SELECT key_hash FROM licenses WHERE id=?", (lic["id"],)).fetchone()[0] == \
        security.hash_key(PEPPER, lic["key"])
    assert logged.post_form(url, data, url).status_code == 200  # the same token still works after the refusal


def test_regenerate_key_forged_token_is_rejected(logged, db_, lic):
    url = f"/licenses/{lic['pid']}/regenerate-key"
    r = logged.post_form(url, {"understand": "on", "token": "forged"}, url)
    assert r.status_code == 303 and "duplicate_regenerate" in r.headers["location"]
    assert db_.execute("SELECT COUNT(*) FROM audit_log WHERE action='license.key_regenerated'").fetchone()[0] == 0


def test_regenerate_key_refused_for_revoked_and_unknown(logged, db_, lic):
    _, data = regen_form(logged, lic["pid"])
    licenses.set_status(db_, lic["pid"], "revoked", T0)
    url = f"/licenses/{lic['pid']}/regenerate-key"
    assert "regenerate-key" not in logged.get(f"/licenses/{lic['pid']}").text
    g = logged.get(url)
    assert g.status_code == 303 and "invalid_state" in g.headers["location"]
    r = logged.post_form(url, data, f"/licenses/{lic['pid']}")
    assert r.status_code == 303 and "invalid_state" in r.headers["location"]
    assert db_.execute("SELECT key_hash FROM licenses WHERE id=?", (lic["id"],)).fetchone()[0] == \
        security.hash_key(PEPPER, lic["key"])
    assert logged.get("/licenses/lic_nope/regenerate-key").status_code == 404


def test_issue_free_license_without_expiry_gets_long_expiry(logged, db_, lic):
    data, _ = issue_form(logged, lic["cid"], plan="free")
    r = logged.post("/licenses/new", data={**data, "csrf_token": logged.csrf("/licenses/new")})
    assert r.status_code == 200, r.text[:300]
    row = db_.execute("SELECT expires_at, plan_code FROM licenses ORDER BY id DESC LIMIT 1").fetchone()
    assert row["plan_code"] == "free" and row["expires_at"] == T0 + 3650 * DAY


# ---- anonymize customer ---------------------------------------------------------------------------------
def test_anonymize_confirm_page_and_button(logged, lic):
    detail = logged.get(f"/customers/{lic['cid']}")
    assert f"/customers/{lic['cid']}/anonymize" in detail.text and "Anonimizar cliente" in detail.text
    page = logged.get(f"/customers/{lic['cid']}/anonymize")
    assert page.status_code == 200 and "no se puede deshacer" in page.text
    assert 'name="understand"' in page.text and "csrf_token" in page.text and "Ana Pérez" in page.text


def test_anonymize_post_success(logged, db_, lic):
    url = f"/customers/{lic['cid']}/anonymize"
    r = logged.post_form(url, {"understand": "on"}, url)
    assert r.status_code == 303 and r.headers["location"] == f"/customers/{lic['cid']}?msg=anonymized"
    c = db_.execute("SELECT * FROM customers WHERE id=?", (lic["cid"],)).fetchone()
    assert c["name"] == "Cliente anonimizado" and c["email"] == f"anon-{lic['cid']}@invalid"
    assert status_of(db_, lic["pid"]) == "revoked"
    a = last_audit(db_, "customer.anonymized")
    assert a["actor"] == ACTOR and a["entity_id"] == str(lic["cid"])
    page = logged.get(r.headers["location"])
    assert "anonimizado" in page.text and "ana@example.com" not in page.text
    assert f"/customers/{lic['cid']}/anonymize" not in page.text  # no button once anonymized


def test_anonymize_requires_the_checkbox(logged, db_, lic):
    url = f"/customers/{lic['cid']}/anonymize"
    r = logged.post_form(url, {}, url)
    assert r.status_code == 422 and "Marca la casilla" in r.text
    assert db_.execute("SELECT email FROM customers WHERE id=?", (lic["cid"],)).fetchone()[0] == "ana@example.com"
    assert last_audit(db_, "customer.anonymized") is None


def test_anonymize_already_anonymized_and_unknown(logged, db_, lic):
    url = f"/customers/{lic['cid']}/anonymize"
    logged.post_form(url, {"understand": "on"}, url)
    g = logged.get(url)
    assert g.status_code == 303 and "msg=already_anonymized" in g.headers["location"]
    p = logged.post_form(url, {"understand": "on"}, f"/customers/{lic['cid']}")
    assert p.status_code == 303 and "msg=already_anonymized" in p.headers["location"]
    assert db_.execute("SELECT COUNT(*) FROM audit_log WHERE action='customer.anonymized'").fetchone()[0] == 1
    assert logged.get("/customers/999/anonymize").status_code == 404
