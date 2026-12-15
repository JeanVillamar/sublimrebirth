import json
import logging
import re

from payments_helpers import order_event, post_event
from conftest import INSTALLER_NAME, T0
from app import downloads

ORIGIN = "https://sublimrebirth.com"


def claim(client, cid="chk_secret_value_123", **kw):
    return client.get("/v1/checkout/claim", params={"checkout_id": cid}, **kw)


def test_pending_until_webhook_arrives_then_ok_once(pay_client, clock):
    r = claim(pay_client)
    assert r.status_code == 202 and r.json() == {"status": "pending"}
    post_event(pay_client, clock, order_event(product="prod_ind_year_once"))
    r = claim(pay_client)
    assert r.status_code == 200
    b = r.json()
    assert b["status"] == "ok" and re.fullmatch(r"SUBF(-[0-9A-Z]{4}){4}", b["license_key"])
    assert b["plan"] == "individual" and b["expires_at"] == T0 + 365 * 86400 + 3 * 86400
    token = b["download_url"].rsplit("/", 1)[1]
    assert pay_client.get(f"/v1/downloads/{token}").status_code == 200
    r2 = claim(pay_client)
    assert r2.status_code == 410 and r2.json()["error"]["code"] == "already_claimed"
    assert "soporte" in r2.json()["error"]["message"].lower()


def test_issued_key_actually_activates(pay_client, clock):
    from helpers import Device
    post_event(pay_client, clock, order_event())
    key = claim(pay_client).json()["license_key"]
    assert Device().activate(pay_client, key, clock()).status_code == 200


def test_claim_expires_and_key_is_destroyed(pay_client, pay_conn, pay_settings, clock):
    post_event(pay_client, clock, order_event())
    clock.advance(pay_settings.claim_ttl_seconds + 1)
    r = claim(pay_client)
    assert r.status_code == 410 and r.json()["error"]["code"] == "claim_expired"
    assert pay_conn.execute("SELECT COUNT(*) FROM checkout_claims WHERE key_enc IS NOT NULL").fetchone()[0] == 0


def test_key_never_in_database_files_or_logs(pay_client, pay_settings, clock, caplog):
    caplog.set_level(logging.DEBUG)
    post_event(pay_client, clock, order_event())
    key = claim(pay_client).json()["license_key"]
    claim(pay_client)
    raw = b""
    import glob
    for f in glob.glob(pay_settings.database_path + "*"):
        raw += open(f, "rb").read()
    assert key.encode() not in raw
    server_logs = "\n".join(r.getMessage() for r in caplog.records if r.name != "httpx")  # httpx logs the test's own URL
    assert key not in caplog.text and "chk_secret_value_123" not in server_logs


def test_key_is_encrypted_in_pending_claim_row(pay_client, pay_conn, pay_settings, clock):
    post_event(pay_client, clock, order_event())
    blob = pay_conn.execute("SELECT key_enc FROM checkout_claims").fetchone()[0]
    assert isinstance(blob, bytes) and not blob.startswith(b"SUBF")
    raw = open(pay_settings.database_path, "rb").read()
    assert b"chk_secret_value_123" not in raw  # only a keyed hash of the checkout id is stored


def test_wrong_checkout_id_stays_pending_and_never_leaks(pay_client, clock):
    post_event(pay_client, clock, order_event())
    r = claim(pay_client, "chk_other")
    assert r.status_code == 202 and "license_key" not in r.json()


def test_missing_or_oversized_checkout_id_is_bad_request(pay_client):
    assert pay_client.get("/v1/checkout/claim").status_code == 422
    assert claim(pay_client, "x" * 300).status_code == 422


def test_revoked_license_cannot_be_claimed(pay_client, clock):
    post_event(pay_client, clock, order_event(sub="s1"))
    post_event(pay_client, clock, order_event(etype="order.refunded", sub="s1"))
    r = claim(pay_client)
    assert r.status_code == 403 and r.json()["error"]["code"] == "license_revoked"


def test_renewal_claim_returns_extension_without_key(pay_client, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="s1", checkout="c1"))
    claim(pay_client, "c1")
    clock.advance(30 * 86400)
    post_event(pay_client, clock, order_event(order_id="o2", sub="s1", checkout="c2", reason="subscription_cycle"))
    r = claim(pay_client, "c2")
    assert r.status_code == 200 and r.json()["status"] == "extended" and r.json()["license_key"] is None
    assert claim(pay_client, "c2").status_code == 200  # nothing secret, safe to repeat


def test_claim_without_manifest_still_delivers_key(pay_client, downloads_dir, clock):
    (downloads_dir / "downloads.json").unlink()
    post_event(pay_client, clock, order_event())
    b = claim(pay_client).json()
    assert b["license_key"].startswith("SUBF-") and b["download_url"] is None


def test_claim_rate_limited_per_ip(pay_settings, clock):
    import dataclasses
    from fastapi.testclient import TestClient
    from conftest import build_app
    app = build_app(dataclasses.replace(pay_settings, rate_limit_ip_per_min=3), clock)
    with TestClient(app) as c:
        codes = [claim(c, f"x{i}").status_code for i in range(5)]
    assert codes[:3] == [202, 202, 202] and codes[3] == 429


def test_cors_only_for_site_origins_on_claim(pay_client):
    ok = claim(pay_client, headers={"Origin": ORIGIN})
    assert ok.headers["access-control-allow-origin"] == ORIGIN
    assert "access-control-allow-origin" not in claim(pay_client, headers={"Origin": "https://evil.example"}).headers
    pre = pay_client.options("/v1/checkout/claim", headers={
        "Origin": "https://www.sublimrebirth.com", "Access-Control-Request-Method": "GET"})
    assert pre.status_code == 204 and pre.headers["access-control-allow-origin"] == "https://www.sublimrebirth.com"
    # the device-proof endpoints stay closed to the website origin
    assert pay_client.get("/v1/keys", headers={"Origin": ORIGIN}).headers.get("access-control-allow-origin") is None
