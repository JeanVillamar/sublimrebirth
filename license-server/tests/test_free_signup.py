import dataclasses
import glob
import logging

from fastapi.testclient import TestClient

from conftest import build_app

ORIGIN = "https://sublimrebirth.com"
URL = "/v1/free/signup"


def signup(client, email="nuevo@example.com", **extra):
    return client.post(URL, json={"email": email, **extra}, headers={"Origin": ORIGIN})


def test_signup_issues_free_license_and_download_link(pay_client, pay_conn):
    r = signup(pay_client)
    assert r.status_code == 200
    b = r.json()
    assert b["license_key"].startswith("SUBF-") and b["plan"] == "free" and b["download_url"]
    lic = pay_conn.execute("SELECT l.plan_code, l.status, c.email FROM licenses l JOIN customers c "
                           "ON c.id=l.customer_id").fetchone()
    assert tuple(lic) == ("free", "active", "nuevo@example.com")
    assert r.headers["access-control-allow-origin"] == ORIGIN
    assert pay_client.get(b["download_url"].replace("https://licencias.example.test", "")).status_code == 200


def test_duplicate_email_is_409_and_does_not_reveal_key(pay_client, pay_conn):
    signup(pay_client)
    r = signup(pay_client, "  NUEVO@Example.com ")
    assert r.status_code == 409 and r.json()["error"]["code"] == "already_registered"
    assert "license_key" not in r.text and "soporte" in r.json()["error"]["message"].lower()
    assert pay_conn.execute("SELECT COUNT(*) FROM licenses").fetchone()[0] == 1


def test_existing_paying_customer_can_still_get_one_free_license(pay_client, pay_conn, clock):
    from payments_helpers import order_event, post_event
    post_event(pay_client, clock, order_event(email="buyer@example.com"))
    assert signup(pay_client, "buyer@example.com").status_code == 200
    assert pay_conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0] == 1


def test_bad_email_rejected(pay_settings, clock):
    pay_client = TestClient(build_app(dataclasses.replace(pay_settings, free_signup_ip_per_hour=100), clock))
    for e in ("", "nope", "a@b", "a b@example.com", "x@" + "a" * 300 + ".com", "<script>@example.com"):
        assert signup(pay_client, e).status_code == 422, e


def test_honeypot_returns_ok_without_issuing(pay_client, pay_conn):
    r = signup(pay_client, "bot@example.com", website="http://spam.example")
    assert r.status_code == 200 and "license_key" not in r.json()
    assert pay_conn.execute("SELECT COUNT(*) FROM licenses").fetchone()[0] == 0


def test_rate_limit_per_ip_and_per_email(pay_settings, clock):
    s = dataclasses.replace(pay_settings, free_signup_ip_per_hour=3, free_signup_email_per_hour=2)
    with TestClient(build_app(s, clock)) as c:
        assert [signup(c, f"u{i}@example.com").status_code for i in range(4)] == [200, 200, 200, 429]
    with TestClient(build_app(dataclasses.replace(s, free_signup_ip_per_hour=100, database_path=s.database_path + "2"),
                              clock)) as c:
        assert [signup(c, "same@example.com").status_code for _ in range(3)] == [200, 409, 429]


def test_key_not_stored_or_logged(pay_client, pay_settings, caplog):
    caplog.set_level(logging.DEBUG)
    key = signup(pay_client).json()["license_key"]
    raw = b"".join(open(f, "rb").read() for f in glob.glob(pay_settings.database_path + "*"))
    assert key.encode() not in raw and key not in caplog.text


def test_cors_preflight_and_foreign_origin(pay_client):
    pre = pay_client.options(URL, headers={"Origin": ORIGIN, "Access-Control-Request-Method": "POST",
                                           "Access-Control-Request-Headers": "content-type"})
    assert pre.status_code == 204 and pre.headers["access-control-allow-origin"] == ORIGIN
    bad = pay_client.post(URL, json={"email": "x@example.com"}, headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers


def test_webhook_has_no_cors(pay_client, clock):
    from payments_helpers import order_event, post_event
    body = pay_client.options("/v1/webhooks/polar", headers={"Origin": ORIGIN, "Access-Control-Request-Method": "POST"})
    assert body.status_code in (403, 404, 405) and "access-control-allow-origin" not in body.headers


def test_zero_signup_limits_answer_429_not_500(pay_settings, clock):
    for field in ("free_signup_ip_per_hour", "free_signup_email_per_hour"):
        s = dataclasses.replace(pay_settings, database_path=pay_settings.database_path + field, **{field: 0})
        with TestClient(build_app(s, clock)) as c:
            r = signup(c)
            assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited", field


def test_duplicate_customer_rows_still_find_the_existing_free_license(pay_client, pay_conn, clock):
    from app import licenses
    first = licenses.add_customer(pay_conn, "Dup A", "dup@example.com", clock())
    second = licenses.add_customer(pay_conn, "Dup B", "dup@example.com", clock())
    licenses.issue_license(pay_conn, pay_client.app.state.settings, second, licenses.FREE_PLAN_CODE, "annual",
                           clock() + 86400, clock())
    assert first != second
    assert signup(pay_client, "dup@example.com").status_code == 409
