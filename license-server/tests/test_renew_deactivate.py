import pytest

from app import signing
from tests.conftest import T0
from tests.helpers import Device


def keyset(client):
    return {k["kid"]: k["public_key"] for k in client.get("/v1/keys").json()["keys"]}


def activated(client, issue, clock, plan="individual", days=30, label="PC-1"):
    key, lic = issue(plan, days)
    d = Device(label)
    r = d.activate(client, key, clock())
    assert r.status_code == 200, r.text
    return key, lic, d, r.json()["activation_id"]


def renew(client, d, act, clock, **kw):
    return d.request(client, "POST", "/v1/renew", {"activation_id": act}, clock(), **kw)


def test_renew_success_issues_fresh_lease(client, issue, clock):
    _, lic, d, act = activated(client, issue, clock)
    clock.advance(3 * 86400)
    r = renew(client, d, act, clock)
    assert r.status_code == 200, r.text
    p = signing.verify_lease(r.json()["lease"], keyset(client))
    assert p["issued_at"] == clock() and p["lease_expires_at"] == clock() + 7 * 86400
    assert p["device_id"] == d.device_id and p["activation_id"] == act
    assert r.json()["server_time"] == clock()


def test_renew_lease_capped_at_license_expiry(client, issue, clock):
    _, _, d, act = activated(client, issue, clock, days=10)
    clock.advance(8 * 86400)
    p = signing.verify_lease(renew(client, d, act, clock).json()["lease"], keyset(client))
    assert p["lease_expires_at"] == T0 + 10 * 86400


def test_expired_license_renew_denied_without_lease(client, issue, clock):
    _, _, d, act = activated(client, issue, clock, days=2)
    clock.advance(3 * 86400)
    r = renew(client, d, act, clock)
    assert r.status_code == 403 and r.json()["error"]["code"] == "license_expired"
    assert "lease" not in r.text


def test_suspend_then_resume_affects_next_renew(client, issue, clock, conn):
    _, lic, d, act = activated(client, issue, clock)
    conn.execute("UPDATE licenses SET status='suspended' WHERE public_id=?", (lic,))
    r = renew(client, d, act, clock)
    assert r.status_code == 403 and r.json()["error"]["code"] == "license_suspended"
    conn.execute("UPDATE licenses SET status='active' WHERE public_id=?", (lic,))
    assert renew(client, d, act, clock).status_code == 200


def test_revocation_takes_effect_on_renew(client, issue, clock, conn):
    _, lic, d, act = activated(client, issue, clock)
    conn.execute("UPDATE licenses SET status='revoked' WHERE public_id=?", (lic,))
    r = renew(client, d, act, clock)
    assert r.status_code == 403 and r.json()["error"]["code"] == "license_revoked"
    assert conn.execute("SELECT COUNT(*) FROM audit_log WHERE action='renew.denied'").fetchone()[0] == 1


def test_device_cannot_renew_foreign_activation(client, issue, clock):
    _, _, d1, act1 = activated(client, issue, clock, plan="workshop")
    other = Device("PC-2")
    key2, _ = issue("individual")
    assert other.activate(client, key2, clock()).status_code == 200
    r = renew(client, other, act1, clock)
    assert r.status_code == 404 and r.json()["error"]["code"] == "activation_not_found"


def test_unknown_device_renew_not_found(client, issue, clock):
    r = renew(client, Device(), "act_doesnotexist", clock)
    assert r.status_code == 404 and r.json()["error"]["code"] == "activation_not_found"


def test_renew_replayed_nonce_and_stale_timestamp(client, issue, clock):
    _, _, d, act = activated(client, issue, clock)
    assert renew(client, d, act, clock, nonce="renew-nonce-1").status_code == 200
    assert renew(client, d, act, clock, nonce="renew-nonce-1").json()["error"]["code"] == "replayed_nonce"
    r = d.request(client, "POST", "/v1/renew", {"activation_id": act}, clock() - 600)
    assert r.status_code == 401 and r.json()["error"]["code"] == "stale_timestamp"
    assert r.json()["error"]["server_time"] == clock()


def test_copied_license_file_cannot_renew_without_private_key(client, issue, clock):
    _, _, d, act = activated(client, issue, clock)
    thief = Device("thief")
    h = thief.headers("POST", "/v1/renew", b'{"activation_id": "%s"}' % act.encode(), clock())
    h["X-Device-Id"] = d.device_id  # claims the victim's identity, signs with the wrong key
    r = client.post("/v1/renew", content=b'{"activation_id": "%s"}' % act.encode(), headers=h)
    assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_signature"


def test_clock_rollback_detected_on_renew(client, issue, clock):
    _, _, d, act = activated(client, issue, clock)
    clock.advance(100)
    assert renew(client, d, act, clock).status_code == 200
    # the device clock jumps back 70s while still inside the skew window
    r = d.request(client, "POST", "/v1/renew", {"activation_id": act}, clock() - 70)
    assert r.status_code == 409 and r.json()["error"]["code"] == "clock_rollback_detected"
    assert r.json()["error"]["server_time"] == clock()
    assert renew(client, d, act, clock).status_code == 200


def test_deactivate_frees_seat_and_allows_transfer(client, issue, clock):
    key, _, d1, act = activated(client, issue, clock)
    d2 = Device("PC-2")
    assert d2.activate(client, key, clock()).status_code == 409
    r = d1.request(client, "POST", "/v1/deactivate", {"activation_id": act}, clock())
    assert r.status_code == 200 and r.json()["status"] == "deactivated"
    assert d2.activate(client, key, clock()).status_code == 200
    # old device can no longer renew
    assert renew(client, d1, act, clock).json()["error"]["code"] == "activation_not_found"
    # old device is blocked from coming back while the seat is taken
    assert d1.activate(client, key, clock()).status_code == 409


def test_deactivate_idempotent_and_ownership(client, issue, clock):
    key, _, d1, act = activated(client, issue, clock)
    assert d1.request(client, "POST", "/v1/deactivate", {"activation_id": act}, clock()).status_code == 200
    assert d1.request(client, "POST", "/v1/deactivate", {"activation_id": act}, clock()).status_code == 200
    d2 = Device("PC-2")
    d2.activate(client, key, clock())
    r = d2.request(client, "POST", "/v1/deactivate", {"activation_id": act}, clock())
    assert r.status_code == 404 and r.json()["error"]["code"] == "activation_not_found"


def test_reactivation_of_same_device_after_deactivate(client, issue, clock):
    key, _, d, act = activated(client, issue, clock)
    d.request(client, "POST", "/v1/deactivate", {"activation_id": act}, clock())
    r = d.activate(client, key, clock())
    assert r.status_code == 200 and r.json()["activation_id"] == act


def test_status_endpoint(client, issue, clock):
    _, lic, d, act = activated(client, issue, clock)
    r = d.request(client, "GET", "/v1/status", None, clock(), params={"activation_id": act})
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["activation"]["status"] == "active" and b["license"]["status"] == "active"
    assert b["license"]["plan"] == "individual" and "lease" not in b and b["server_time"] == clock()
    other = Device()
    r2 = other.request(client, "GET", "/v1/status", None, clock(), params={"activation_id": act})
    assert r2.status_code == 404


def test_renew_bad_body(client, issue, clock):
    _, _, d, _ = activated(client, issue, clock)
    r = d.request(client, "POST", "/v1/renew", {"wrong": 1}, clock())
    assert r.status_code == 422 and r.json()["error"]["code"] == "bad_request"
