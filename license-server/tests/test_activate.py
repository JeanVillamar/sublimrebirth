import json
import logging
import re
import threading
import uuid
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app import signing
from app.config import Settings
from tests.conftest import T0, build_app
from tests.helpers import Device


def keyset(client):
    return {k["kid"]: k["public_key"] for k in client.get("/v1/keys").json()["keys"]}


def test_activation_valid_key_returns_verifiable_lease(client, issue, clock):
    key, lic_id = issue()
    dev = Device()
    r = dev.activate(client, key, clock())
    assert r.status_code == 200, r.text
    body = r.json()
    payload = signing.verify_lease(body["lease"], keyset(client))
    assert payload["device_id"] == dev.device_id
    assert payload["license_id"] == lic_id and payload["plan"] == "individual"
    assert payload["status"] == "active" and payload["grace"] == "none"
    assert payload["activation_id"] == body["activation_id"]
    assert payload["lease_expires_at"] == T0 + 7 * 86400
    assert payload["license_expires_at"] == T0 + 30 * 86400
    assert payload["issued_at"] == T0 and payload["server_time"] == T0


def test_lease_never_outlives_license(client, issue, clock):
    key, _ = issue(days=2)
    r = Device().activate(client, key, clock())
    p = signing.verify_lease(r.json()["lease"], keyset(client))
    assert p["lease_expires_at"] == p["license_expires_at"] == T0 + 2 * 86400


def test_unknown_and_wrong_key_get_identical_response(client, issue, clock):
    issue()
    d = Device()
    a = d.activate(client, "SUBF-AAAA-BBBB-CCCC-DDDD", clock())
    b = d.activate(client, "not-a-key-at-all", clock())
    assert a.status_code == b.status_code
    assert a.json() == b.json()
    assert a.json()["error"]["code"] == "invalid_license"


def test_license_key_not_stored_in_database(conn, issue):
    key, _ = issue()
    assert re.fullmatch(r"SUBF(-[0-9A-HJKMNP-TV-Z]{4}){4}", key)
    dump = "\n".join(str(tuple(r)) for t in ("licenses", "audit_log") for r in conn.execute(f"SELECT * FROM {t}"))
    assert key not in dump and key.replace("-", "") not in dump


def test_license_keys_are_unique_and_random(conn, settings, clock):
    from app import licenses
    c = licenses.add_customer(conn, "X", "x@x.com", now=1)
    keys = {licenses.issue_license(conn, settings, c, "individual", "monthly", 9e9, 1)["key"] for _ in range(50)}
    assert len(keys) == 50


@pytest.mark.parametrize("plan,limit", [("individual", 1), ("workshop", 3)])
def test_device_limit_per_plan(client, issue, clock, plan, limit):
    key, _ = issue(plan)
    for i in range(limit):
        assert Device(f"PC-{i}").activate(client, key, clock()).status_code == 200
    r = Device("EXTRA").activate(client, key, clock())
    assert r.status_code == 409
    err = r.json()["error"]
    assert err["code"] == "device_limit_reached"
    assert len(err["devices"]) == limit
    assert all(set(d) == {"label", "device_id"} and d["device_id"].endswith("…") for d in err["devices"])
    assert key not in r.text


def test_concurrent_activations_never_exceed_limit(settings, clock, tmp_path):
    app = build_app(replace(settings, rate_limit_ip_per_min=10000), clock)
    from app import licenses
    conn = app.state.connect()
    cust = licenses.add_customer(conn, "C", "c@x.com", now=clock())
    key = licenses.issue_license(conn, settings, cust, "workshop", "monthly", clock() + 99999, clock())["key"]
    n = 3
    results = []
    lock = threading.Lock()
    barrier = threading.Barrier(n + 5)

    def worker(i):
        d = Device(f"PC-{i}")
        with TestClient(app) as c:
            barrier.wait()
            r = d.activate(c, key, clock())
        with lock:
            results.append(r.status_code)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(n + 5)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(results) == [200] * n + [409] * 5
    assert conn.execute("SELECT COUNT(*) FROM activations WHERE status='active'").fetchone()[0] == n


def test_retry_with_same_request_id_does_not_consume_seat(client, issue, clock, conn):
    key, _ = issue()
    d = Device()
    rid = uuid.uuid4().hex
    a = d.activate(client, key, clock(), request_id=rid)
    b = d.activate(client, key, clock(), request_id=rid)
    c = d.activate(client, key, clock())  # same device, new request id: still idempotent
    assert a.status_code == b.status_code == c.status_code == 200
    assert a.json()["activation_id"] == b.json()["activation_id"] == c.json()["activation_id"]
    assert conn.execute("SELECT COUNT(*) FROM activations").fetchone()[0] == 1
    other = Device("OTHER").activate(client, key, clock())
    assert other.status_code == 409


@pytest.mark.parametrize("status,sql_status,code", [
    ("suspended", "suspended", "license_suspended"),
    ("revoked", "revoked", "license_revoked"),
])
def test_blocked_licenses_cannot_activate(client, issue, clock, conn, status, sql_status, code):
    key, lic = issue()
    conn.execute("UPDATE licenses SET status=? WHERE public_id=?", (sql_status, lic))
    r = Device().activate(client, key, clock())
    assert r.status_code == 403 and r.json()["error"]["code"] == code


def test_expired_license_cannot_activate(client, issue, clock):
    key, _ = issue(days=1)
    clock.advance(2 * 86400)
    r = Device().activate(client, key, clock())
    assert r.status_code == 403 and r.json()["error"]["code"] == "license_expired"


def test_replayed_nonce_rejected(client, issue, clock):
    key, _ = issue()
    d = Device()
    assert d.activate(client, key, clock(), nonce="nonce-aaaaaaaa").status_code == 200
    r = d.activate(client, key, clock(), nonce="nonce-aaaaaaaa")
    assert r.status_code == 401 and r.json()["error"]["code"] == "replayed_nonce"


@pytest.mark.parametrize("delta", [-301, 301])
def test_stale_timestamp_rejected_with_server_time(client, issue, clock, delta):
    key, _ = issue()
    r = Device().activate(client, key, clock() + delta)
    assert r.status_code == 401
    err = r.json()["error"]
    assert err["code"] == "stale_timestamp" and err["server_time"] == T0


def test_timestamp_inside_skew_accepted(client, issue, clock):
    key, _ = issue()
    assert Device().activate(client, key, clock() - 299).status_code == 200


def test_invalid_signature_variants(client, issue, clock):
    key, _ = issue()
    d = Device()
    body = json.dumps({"license_key": key, "device_pub": d.pub, "request_id": "r" * 12}).encode()
    h = d.headers("POST", "/v1/activate", body, clock())
    # body tampered after signing
    tampered = body.replace(b'"r' + b'r', b'"x' + b'x')
    r = client.post("/v1/activate", content=tampered, headers=h)
    assert r.json()["error"]["code"] == "invalid_signature"
    # signature by a different key
    other = Device()
    h2 = other.headers("POST", "/v1/activate", body, clock())
    h2["X-Device-Id"] = d.device_id
    assert client.post("/v1/activate", content=body, headers=h2).json()["error"]["code"] == "invalid_signature"
    # device id not matching the public key
    h3 = d.headers("POST", "/v1/activate", body, clock())
    h3["X-Device-Id"] = other.device_id
    assert client.post("/v1/activate", content=body, headers=h3).json()["error"]["code"] == "invalid_signature"
    # missing headers
    assert client.post("/v1/activate", content=body, headers={"Content-Type": "application/json"}
                       ).json()["error"]["code"] == "invalid_signature"


def test_bad_request_envelope(client, clock):
    d = Device()
    r = d.request(client, "POST", "/v1/activate", {"nope": 1}, clock())
    assert r.status_code == 422 and r.json()["error"]["code"] == "bad_request"
    r = d.request(client, "POST", "/v1/activate", {"license_key": "x", "device_pub": "short", "request_id": "12345678"}, clock())
    assert r.status_code == 422


def test_keys_endpoint_lists_public_keys_only(client):
    r = client.get("/v1/keys")
    assert r.status_code == 200
    ks = r.json()["keys"]
    assert len(ks) == 1 and set(ks[0]) == {"kid", "public_key", "status"}


def test_per_ip_rate_limit(settings, clock, issue):
    app = build_app(replace(settings, rate_limit_ip_per_min=3), clock)
    with TestClient(app) as c:
        d = Device()
        codes = [d.activate(c, "SUBF-AAAA-BBBB-CCCC-DDDD", clock()).status_code for _ in range(5)]
        assert codes[:3] == [404] * 3 and codes[3:] == [429, 429]
        r = d.activate(c, "SUBF-AAAA-BBBB-CCCC-DDDD", clock())
        assert r.json()["error"]["code"] == "rate_limited" and int(r.headers["Retry-After"]) >= 1
        clock.advance(60)
        assert d.activate(c, "SUBF-AAAA-BBBB-CCCC-DDDD", clock()).status_code == 404


def test_key_lockout_after_failures_then_recovers(settings, clock):
    app = build_app(replace(settings, rate_limit_ip_per_min=1000), clock)
    with TestClient(app) as c:
        bad = "SUBF-AAAA-BBBB-CCCC-DDDD"
        codes = [Device().activate(c, bad, clock()).status_code for _ in range(7)]
        assert codes == [404] * 5 + [429] * 2
        clock.advance(15 * 60 + 1)
        assert Device().activate(c, bad, clock()).status_code == 404


def test_successful_activation_not_blocked_by_other_keys_failures(client, issue, clock):
    key, _ = issue()
    for _ in range(4):
        Device().activate(client, "SUBF-AAAA-BBBB-CCCC-DDDD", clock())
    assert Device().activate(client, key, clock()).status_code == 200


def test_x_forwarded_for_ignored_unless_trusted(settings, clock):
    app = build_app(replace(settings, rate_limit_ip_per_min=2), clock)
    with TestClient(app) as c:
        d = Device()
        codes = [d.activate(c, "SUBF-AAAA-BBBB-CCCC-DDDD", clock()).status_code for _ in range(3)]
        # spoofed headers must not give a fresh bucket
        r = c.post("/v1/activate", content=b"{}", headers={"X-Forwarded-For": "9.9.9.9"})
        assert codes == [404, 404, 429] and r.status_code == 429
    app2 = build_app(replace(settings, rate_limit_ip_per_min=1, trust_proxy=True), clock)
    with TestClient(app2) as c:
        d = Device()
        def go(ip):
            body = json.dumps({"license_key": "SUBF-AAAA-BBBB-CCCC-DDDD", "device_pub": d.pub, "request_id": "r" * 12}).encode()
            h = d.headers("POST", "/v1/activate", body, clock())
            h["X-Forwarded-For"] = ip
            return c.post("/v1/activate", content=body, headers=h).status_code
        assert [go("1.1.1.1"), go("1.1.1.1"), go("2.2.2.2")] == [404, 429, 404]


def test_logs_never_contain_full_license_key(client, issue, clock, caplog):
    caplog.set_level(logging.DEBUG)
    key, _ = issue()
    d = Device()
    d.activate(client, key, clock())
    Device().activate(client, key, clock())  # limit reached
    Device().activate(client, "SUBF-AAAA-BBBB-CCCC-DDDD", clock())
    text = caplog.text
    assert key not in text and key.replace("-", "") not in text
    assert "SUBF-AAAA-BBBB-CCCC-DDDD" not in text
    assert "activation" in text


def test_activation_is_audited_without_key(client, issue, clock, conn):
    key, _ = issue()
    Device().activate(client, key, clock())
    rows = conn.execute("SELECT action, detail_json FROM audit_log WHERE action='activation.created'").fetchall()
    assert len(rows) == 1 and key not in rows[0]["detail_json"]
