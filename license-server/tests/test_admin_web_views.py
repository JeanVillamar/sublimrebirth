import re

import pytest

from app import audit, db, licenses
from tests.conftest import PEPPER, T0
from app.config import Settings

DAY = 86400


@pytest.fixture
def seeded(web_app, web_settings, clock):
    """Customers/licenses in every state + one activation + one payment. Returns dict of ids and plaintext keys."""
    conn = web_app.state.connect()
    out = {"keys": []}
    ana = licenses.add_customer(conn, "Ana Pérez", "ana@example.com", T0)
    evil = licenses.add_customer(conn, "<script>alert(1)</script>", "evil@example.com", T0)
    out["ana"], out["evil"] = ana, evil

    def mk(cust, days, plan="individual"):
        r = licenses.issue_license(conn, web_settings, cust, plan, "monthly", T0 + days * DAY, T0)
        out["keys"].append(r["key"])
        return r

    out["active"] = mk(ana, 30)
    out["soon"] = mk(ana, 5)
    out["far"] = mk(evil, 20)
    out["susp"] = mk(evil, 30)
    out["rev"] = mk(evil, 30)
    out["exp"] = mk(evil, -3)
    licenses.set_status(conn, out["susp"]["public_id"], "suspended", T0)
    licenses.set_status(conn, out["rev"]["public_id"], "revoked", T0)
    licenses.register_payment(conn, out["active"]["public_id"], "30.00", "USD", "REF-77", "monthly", "owner", T0)
    conn.execute("INSERT INTO devices(id, public_key, created_at) VALUES('d'||'e'||'v'||'1234567890', 'pk', ?)", (T0,))
    conn.execute("INSERT INTO activations(public_id, license_id, device_id, label, app_version, status, created_at,"
                 " last_renewed_at) VALUES('act_1', ?, 'dev1234567890', 'PC-Oficina', '0.9.1', 'active', ?, ?)",
                 (out["active"]["id"], T0, T0 + 3600))
    conn.close()
    return out


@pytest.fixture
def logged(web):
    assert web.login().status_code == 303
    return web


@pytest.mark.parametrize("path", ["/", "/customers", "/customers/1", "/licenses", "/licenses/lic_x", "/audit", "/plans"])
def test_views_require_login(web, path):
    r = web.get(path)
    assert r.status_code == 303 and r.headers["location"] == "/login"


def test_dashboard_counts_expiring_and_recent_audit(logged, seeded):
    t = logged.get("/").text
    for status, n in (("active", 3), ("suspended", 1), ("revoked", 1), ("expired", 1)):
        assert re.search(rf'data-stat="{status}">{n}<', t), (status, n)
    assert seeded["soon"]["public_id"] in t          # expires in 5 days
    assert seeded["far"]["public_id"] not in t.split("Vencen en los próximos 14 días")[1].split("Actividad reciente")[0]
    assert "license.issue" in t or "Licencia emitida" in t


def test_customers_list_and_detail_escape_html(logged, seeded):
    t = logged.get("/customers").text
    assert "Ana Pérez" in t and "<script>alert(1)</script>" not in t and "&lt;script&gt;" in t
    d = logged.get(f"/customers/{seeded['ana']}").text
    assert "ana@example.com" in d and seeded["active"]["public_id"] in d
    assert logged.get("/customers/9999").status_code == 404
    assert logged.get("/customers/abc").status_code in (404, 422)


def test_licenses_filter_and_search(logged, seeded):
    ids = {k: seeded[k]["public_id"] for k in ("active", "soon", "far", "susp", "rev", "exp")}
    t = logged.get("/licenses").text
    assert all(i in t for i in ids.values())
    only = logged.get("/licenses?status=suspended").text
    assert ids["susp"] in only and ids["active"] not in only
    exp = logged.get("/licenses?status=expired").text
    assert ids["exp"] in exp and ids["active"] not in exp
    act = logged.get("/licenses?status=active").text
    assert ids["active"] in act and ids["exp"] not in act and ids["susp"] not in act
    assert ids["active"] in logged.get("/licenses?q=ana@example").text
    assert ids["susp"] not in logged.get("/licenses?q=ana@example").text
    assert ids["active"] in logged.get(f"/licenses?q={ids['active'][4:12]}").text
    last4 = seeded["keys"][0][-4:]
    assert ids["active"] in logged.get(f"/licenses?q={last4}").text
    assert logged.get("/licenses?q=%25%25_").status_code == 200  # wildcards are escaped, not an error
    assert logged.get("/licenses?status=bogus").status_code == 200


def test_license_detail_shows_devices_payments_and_never_the_key(logged, seeded, web_app):
    pid = seeded["active"]["public_id"]
    t = logged.get(f"/licenses/{pid}").text
    assert "Individual" in t or "individual" in t
    assert "PC-Oficina" in t and "0.9.1" in t and "act_1" in t
    assert "REF-77" in t and "30.00" in t and "USD" in t
    assert seeded["keys"][0][-4:] in t
    conn = web_app.state.connect()
    h = conn.execute("SELECT key_hash FROM licenses WHERE public_id=?", (pid,)).fetchone()[0]
    conn.close()
    pages = [logged.get(u).text for u in ("/", "/licenses", f"/licenses/{pid}", "/audit", "/customers")]
    for page in pages:
        assert h not in page
        for k in seeded["keys"]:
            assert k not in page and k.replace("-", "") not in page
    assert logged.get("/licenses/lic_nope").status_code == 404


def test_audit_is_paginated(logged, web_app):
    conn = web_app.state.connect()
    for i in range(120):
        audit.log(conn, "admin:cli", "x.test", "thing", i, T0 + i)
    conn.close()
    p1 = logged.get("/audit").text
    assert p1.count("thing:") == 50 and "?page=2" in p1
    p3 = logged.get("/audit?page=3").text
    assert p3.count("thing:") == 20
    assert logged.get("/audit?page=abc").text.count("thing:") == 50
    assert logged.get("/audit?page=999").status_code == 200


def test_plans_list(logged):
    t = logged.get("/plans").text
    assert "individual" in t.lower() and "dispositivos" in t.lower()


def test_plans_page_shows_features(logged):
    t = logged.get("/plans").text
    assert "Gratis" in t and "2 por día" in t and "Ilimitadas" in t


def test_plans_page_survives_a_plan_with_missing_feature_keys(logged, web_app):
    conn = web_app.state.connect()
    licenses.upsert_plan(conn, "custom", "Custom", 1, '{"panel":true}', T0)
    conn.close()
    r = logged.get("/plans")
    assert r.status_code == 200 and "custom" in r.text and "Ilimitadas" in r.text


def test_plans_page_survives_a_plan_whose_features_are_not_an_object(logged, web_app):
    conn = web_app.state.connect()
    licenses.upsert_plan(conn, "arr", "Array", 1, "[]", T0)
    conn.close()
    r = logged.get("/plans")
    assert r.status_code == 200 and "arr" in r.text and "Ilimitadas" in r.text
