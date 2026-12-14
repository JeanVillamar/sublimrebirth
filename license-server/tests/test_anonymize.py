"""Customer anonymization (privacy deletion request): service function and admin CLI."""
import io
import json

import pytest
from payments_helpers import order_event, post_event
from test_free_signup import signup

from app import admin, licenses
from conftest import T0
from helpers import Device

ACTOR = "admin:test"
SECRET_NAME, SECRET_EMAIL = "Juan Privado", "juan.privado@example.com"


@pytest.fixture
def world(pay_client, pay_conn, pay_settings, clock):
    """One customer with: a Polar-paid license (claim pending), a manual license with an active PC, a revoked one."""
    post_event(pay_client, clock, order_event(order_id="ord_x", sub="sub_x", email=SECRET_EMAIL, name=SECRET_NAME))
    cid = pay_conn.execute("SELECT id FROM customers").fetchone()[0]
    manual = licenses.issue_license(pay_conn, pay_settings, cid, "individual", "monthly", T0 + 86400 * 30, T0)
    dead = licenses.issue_license(pay_conn, pay_settings, cid, "individual", "monthly", T0 + 86400 * 30, T0)
    licenses.set_status(pay_conn, dead["public_id"], "revoked", T0)
    act = Device("PC de Juan").activate(pay_client, manual["key"], clock())
    assert act.status_code == 200
    licenses.add_customer(pay_conn, "Otra Persona", "otra@example.com", T0)  # must stay untouched
    return {"cid": cid, "manual": manual, "dead": dead}


def customer(conn, cid):
    return conn.execute("SELECT * FROM customers WHERE id=?", (cid,)).fetchone()


def test_anonymize_replaces_personal_data_with_unique_placeholders(pay_conn, world):
    r = licenses.anonymize_customer(pay_conn, world["cid"], T0, ACTOR)
    assert r["status"] == "anonymized"
    c = customer(pay_conn, world["cid"])
    assert c["email"] == f"anon-{world['cid']}@invalid" and c["name"] == "Cliente anonimizado"
    other = pay_conn.execute("SELECT * FROM customers WHERE email='otra@example.com'").fetchone()
    assert other["name"] == "Otra Persona"
    blob = json.dumps([tuple(row) for t in ("customers", "polar_orders", "audit_log", "activations")
                       for row in pay_conn.execute(f"SELECT * FROM {t}")])
    assert SECRET_EMAIL not in blob and SECRET_NAME not in blob and "PC de Juan" not in blob


def test_anonymize_revokes_licenses_releases_activations_and_wipes_claims(pay_conn, world):
    r = licenses.anonymize_customer(pay_conn, world["cid"], T0, ACTOR)
    statuses = {row[0] for row in pay_conn.execute("SELECT status FROM licenses WHERE customer_id=?", (world["cid"],))}
    assert statuses == {"revoked"}
    assert r["revoked_licenses"] == 2  # the already-revoked one is not counted
    assert pay_conn.execute("SELECT COUNT(*) FROM activations WHERE status='active'").fetchone()[0] == 0
    assert r["released_activations"] == 1
    assert pay_conn.execute("SELECT COUNT(*) FROM checkout_claims WHERE key_enc IS NOT NULL").fetchone()[0] == 0
    assert pay_conn.execute("SELECT customer_email FROM polar_orders").fetchone()[0] == f"anon-{world['cid']}@invalid"


def test_anonymize_keeps_payments(pay_conn, world):
    before = [tuple(r) for r in pay_conn.execute("SELECT * FROM payments")]
    assert before
    licenses.anonymize_customer(pay_conn, world["cid"], T0, ACTOR)
    assert [tuple(r) for r in pay_conn.execute("SELECT * FROM payments")] == before


def test_anonymize_audits_without_personal_data(pay_conn, world):
    licenses.anonymize_customer(pay_conn, world["cid"], T0, ACTOR)
    row = pay_conn.execute("SELECT * FROM audit_log WHERE action='customer.anonymized'").fetchone()
    assert row["actor"] == ACTOR and row["entity"] == "customer" and row["entity_id"] == str(world["cid"])
    d = json.loads(row["detail_json"])
    assert d == {"released_activations": 1, "revoked_licenses": 2}
    assert pay_conn.execute("SELECT COUNT(*) FROM audit_log WHERE action='license.revoke' AND detail_json LIKE "
                            "'%customer_anonymized%'").fetchone()[0] == 2


def test_anonymize_is_idempotent(pay_conn, world):
    licenses.anonymize_customer(pay_conn, world["cid"], T0, ACTOR)
    n = pay_conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0]
    r = licenses.anonymize_customer(pay_conn, world["cid"], T0 + 5, ACTOR)
    assert r == {"status": "already_anonymized", "revoked_licenses": 0, "released_activations": 0}
    assert pay_conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0] == n


def test_anonymize_unknown_customer(pay_conn):
    with pytest.raises(licenses.AdminError):
        licenses.anonymize_customer(pay_conn, 999, T0, ACTOR)


def test_same_email_can_sign_up_again_as_a_brand_new_customer(pay_client, pay_conn, world):
    licenses.anonymize_customer(pay_conn, world["cid"], T0, ACTOR)
    r = signup(pay_client, SECRET_EMAIL)
    assert r.status_code == 200
    new = pay_conn.execute("SELECT * FROM customers WHERE lower(email)=?", (SECRET_EMAIL,)).fetchone()
    assert new["id"] != world["cid"]
    assert customer(pay_conn, world["cid"])["email"] == f"anon-{world['cid']}@invalid"


def test_a_new_purchase_after_anonymizing_creates_a_new_customer(pay_client, pay_conn, clock, world):
    licenses.anonymize_customer(pay_conn, world["cid"], T0, ACTOR)
    post_event(pay_client, clock, order_event(order_id="ord_new", checkout="c2", email=SECRET_EMAIL))
    assert pay_conn.execute("SELECT COUNT(*) FROM customers WHERE lower(email)=?", (SECRET_EMAIL,)).fetchone()[0] == 1


def test_cli_anonymize(pay_settings, pay_conn, world):
    out, err = io.StringIO(), io.StringIO()
    code = admin.main(["customers", "anonymize", str(world["cid"])], settings=pay_settings, now=T0, out=out, err=err)
    assert code == 0 and "anonymized" in out.getvalue()
    assert customer(pay_conn, world["cid"])["name"] == "Cliente anonimizado"
    out2 = io.StringIO()
    assert admin.main(["customers", "anonymize", str(world["cid"])], settings=pay_settings, now=T0, out=out2,
                      err=err) == 0 and "already" in out2.getvalue()
    assert admin.main(["customers", "anonymize", "999"], settings=pay_settings, now=T0, out=io.StringIO(),
                      err=io.StringIO()) == 2
