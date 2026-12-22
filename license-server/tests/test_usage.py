"""Free plan and daily generation quota (POST /v1/usage/consume, /v1/usage/refund)."""
import threading
import uuid
from dataclasses import replace

from fastapi.testclient import TestClient

from app import licenses, signing
from tests.conftest import T0, build_app
from tests.helpers import Device
from tests.sim_client import SimClient, TestClientTransport

# T0 = 2027-01-15 08:00 UTC = 03:00 America/Guayaquil (UTC-5). Next local midnight = 2027-01-16 05:00 UTC.
SECONDS_TO_LOCAL_MIDNIGHT = 21 * 3600
RESETS_AT_TS = T0 + SECONDS_TO_LOCAL_MIDNIGHT
RESETS_AT_ISO = "2027-01-16T00:00:00-05:00"


def rid():
    return uuid.uuid4().hex


def keyset(client):
    return {k["kid"]: k["public_key"] for k in client.get("/v1/keys").json()["keys"]}


def activated(client, issue, clock, plan="free", days=3650):
    key, lic = issue(plan, days)
    d = Device("PC-1")
    r = d.activate(client, key, clock())
    assert r.status_code == 200, r.text
    return lic, d, r.json()["activation_id"], r.json()


def consume(client, d, act, clock, request_id=None, action="generate", **kw):
    return d.request(client, "POST", "/v1/usage/consume",
                     {"activation_id": act, "request_id": request_id or rid(), "action": action}, clock(), **kw)


def refund(client, d, act, clock, request_id, **kw):
    return d.request(client, "POST", "/v1/usage/refund", {"activation_id": act, "request_id": request_id},
                     clock(), **kw)


def code(r):
    return r.json()["error"]["code"]


# ---- plans and lease ----------------------------------------------------------------------------------------
def test_free_plan_seeded(conn):
    import json
    row = conn.execute("SELECT * FROM plans WHERE code='free'").fetchone()
    assert row["name"] == "Gratis" and row["max_devices"] == 1
    assert json.loads(row["features_json"]) == {"panel": True, "daily_generations": 2,
                                                "material_saving": False, "custom_models": False}


def test_paid_plans_have_unlimited_features(conn):
    import json
    for plan, devices in (("individual", 1), ("workshop", 3)):
        row = conn.execute("SELECT * FROM plans WHERE code=?", (plan,)).fetchone()
        assert row["max_devices"] == devices
        assert json.loads(row["features_json"]) == {"panel": True, "daily_generations": None,
                                                    "material_saving": True, "custom_models": True}


def test_free_lease_carries_plan_and_features(client, issue, clock):
    _, d, act, body = activated(client, issue, clock)
    p = signing.verify_lease(body["lease"], keyset(client))
    assert p["plan"] == "free" and p["v"] == 1
    assert p["features"] == {"panel": True, "daily_generations": 2, "material_saving": False,
                             "custom_models": False}
    assert body["license"]["plan"] == "free"
    r = d.request(client, "POST", "/v1/renew", {"activation_id": act}, clock())
    assert signing.verify_lease(r.json()["lease"], keyset(client))["features"]["daily_generations"] == 2


def test_paid_lease_features_unlimited(client, issue, clock):
    _, _, _, body = activated(client, issue, clock, plan="individual", days=30)
    f = signing.verify_lease(body["lease"], keyset(client))["features"]
    assert f["daily_generations"] is None and f["material_saving"] is True and f["custom_models"] is True


# ---- consume ------------------------------------------------------------------------------------------------
def test_two_consumes_ok_third_denied(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    r1 = consume(client, d, act, clock)
    assert r1.status_code == 200
    assert r1.json() == {"allowed": True, "unlimited": False, "limit": 2, "remaining": 1,
                         "resets_at": RESETS_AT_ISO, "resets_at_ts": RESETS_AT_TS, "server_time": T0}
    assert consume(client, d, act, clock).json()["remaining"] == 0
    r3 = consume(client, d, act, clock)
    assert r3.status_code == 429
    err = r3.json()["error"]
    assert err["code"] == "daily_limit_reached" and err["remaining"] == 0 and err["limit"] == 2
    assert err["resets_at"] == RESETS_AT_ISO and err["resets_at_ts"] == RESETS_AT_TS


def test_paid_plans_unlimited_and_not_counted(client, issue, clock, conn):
    _, d, act, _ = activated(client, issue, clock, plan="individual", days=30)
    for _ in range(5):
        r = consume(client, d, act, clock)
        assert r.status_code == 200 and r.json()["allowed"] is True and r.json()["unlimited"] is True
    assert conn.execute("SELECT COUNT(*) FROM generation_usage").fetchone()[0] == 0


def test_plan_without_quota_feature_is_unlimited(client, issue, clock, conn):
    licenses.upsert_plan(conn, "legacy", "Legacy", 1, '{"panel":true}', clock())
    _, d, act, _ = activated(client, issue, clock, plan="legacy", days=30)
    assert consume(client, d, act, clock).json()["unlimited"] is True


def test_consume_is_idempotent_per_request_id(client, issue, clock, conn):
    _, d, act, _ = activated(client, issue, clock)
    r = rid()
    a = consume(client, d, act, clock, request_id=r)
    b = consume(client, d, act, clock, request_id=r)
    assert a.status_code == b.status_code == 200
    assert a.json()["remaining"] == b.json()["remaining"] == 1
    assert conn.execute("SELECT COUNT(*) FROM generation_usage").fetchone()[0] == 1
    assert consume(client, d, act, clock).json()["remaining"] == 0


def test_idempotent_replay_after_limit_returns_original_result(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    first = rid()
    consume(client, d, act, clock, request_id=first)
    consume(client, d, act, clock)
    replay = consume(client, d, act, clock, request_id=first)
    assert replay.status_code == 200 and replay.json()["allowed"] is True


def test_refund_restores_one_and_is_idempotent(client, issue, clock, conn):
    _, d, act, _ = activated(client, issue, clock)
    r1, r2 = rid(), rid()
    consume(client, d, act, clock, request_id=r1)
    consume(client, d, act, clock, request_id=r2)
    assert consume(client, d, act, clock).status_code == 429
    a = refund(client, d, act, clock, r1)
    assert a.status_code == 200 and a.json()["refunded"] is True and a.json()["remaining"] == 1
    b = refund(client, d, act, clock, r1)
    assert b.status_code == 200 and b.json()["remaining"] == 1
    assert conn.execute("SELECT status FROM generation_usage WHERE request_id=?", (r1,)).fetchone()[0] == "refunded"
    assert consume(client, d, act, clock).json()["remaining"] == 0


def test_refund_window_is_ten_minutes(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    inside, outside = rid(), rid()
    consume(client, d, act, clock, request_id=inside)
    consume(client, d, act, clock, request_id=outside)
    clock.advance(600)
    assert refund(client, d, act, clock, inside).status_code == 200
    clock.advance(1)
    r = refund(client, d, act, clock, outside)
    assert r.status_code == 409 and code(r) == "refund_window_expired"


def test_refund_unknown_request_and_retry_of_refunded_consume(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    r = refund(client, d, act, clock, rid())
    assert r.status_code == 404 and code(r) == "usage_not_found"
    used = rid()
    consume(client, d, act, clock, request_id=used)
    refund(client, d, act, clock, used)
    again = consume(client, d, act, clock, request_id=used)
    assert again.status_code == 409 and code(again) == "request_refunded"


def test_refund_on_unlimited_plan_is_noop(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock, plan="individual", days=30)
    r = refund(client, d, act, clock, rid())
    assert r.status_code == 200 and r.json()["unlimited"] is True and r.json()["refunded"] is False


def test_day_rolls_over_at_guayaquil_midnight(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    consume(client, d, act, clock)
    consume(client, d, act, clock)
    clock.advance(SECONDS_TO_LOCAL_MIDNIGHT - 1)  # 23:59:59 local
    assert consume(client, d, act, clock).status_code == 429
    clock.advance(1)  # 00:00:00 next local day
    r = consume(client, d, act, clock)
    assert r.status_code == 200 and r.json()["remaining"] == 1
    assert r.json()["resets_at"] == "2027-01-17T00:00:00-05:00"


def test_utc_midnight_does_not_reset(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    consume(client, d, act, clock)
    consume(client, d, act, clock)
    clock.advance(16 * 3600)  # 00:00 UTC next day = 19:00 local same day
    assert consume(client, d, act, clock).status_code == 429


def test_quota_is_per_license_across_activations_of_same_license_only(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    _, d2, act2, _ = activated(client, issue, clock)  # a different free license
    consume(client, d, act, clock)
    consume(client, d, act, clock)
    assert consume(client, d2, act2, clock).json()["remaining"] == 1


# ---- authorization ------------------------------------------------------------------------------------------
def test_other_device_cannot_use_activation(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    _, other, _, _ = activated(client, issue, clock)
    r = consume(client, other, act, clock)
    assert r.status_code == 404 and code(r) == "activation_not_found"
    r = refund(client, other, act, clock, rid())
    assert r.status_code == 404 and code(r) == "activation_not_found"


def test_refund_cannot_touch_other_licenses_rows(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    _, d2, act2, _ = activated(client, issue, clock)
    mine = rid()
    consume(client, d, act, clock, request_id=mine)
    r = refund(client, d2, act2, clock, mine)
    assert r.status_code == 404 and code(r) == "usage_not_found"


def test_deactivated_activation_rejected(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    d.request(client, "POST", "/v1/deactivate", {"activation_id": act}, clock())
    assert code(consume(client, d, act, clock)) == "activation_not_found"


def test_license_states_rejected(client, issue, clock, conn):
    lic, d, act, _ = activated(client, issue, clock)
    for status, expected in (("revoked", "license_revoked"), ("suspended", "license_suspended")):
        conn.execute("UPDATE licenses SET status=? WHERE public_id=?", (status, lic))
        r = consume(client, d, act, clock)
        assert r.status_code == 403 and code(r) == expected
    conn.execute("UPDATE licenses SET status='active', expires_at=? WHERE public_id=?", (clock() - 1, lic))
    r = consume(client, d, act, clock)
    assert r.status_code == 403 and code(r) == "license_expired"


def test_nonce_replay_rejected(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    assert consume(client, d, act, clock, nonce="nonce-aaaaaaaa").status_code == 200
    r = consume(client, d, act, clock, nonce="nonce-aaaaaaaa")
    assert r.status_code == 401 and code(r) == "replayed_nonce"
    r = refund(client, d, act, clock, rid(), nonce="nonce-bbbbbbbb")
    r = refund(client, d, act, clock, rid(), nonce="nonce-bbbbbbbb")
    assert r.status_code == 401 and code(r) == "replayed_nonce"


def test_stale_timestamp_and_bad_signature_rejected(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    body = {"activation_id": act, "request_id": rid(), "action": "generate"}
    r = d.request(client, "POST", "/v1/usage/consume", body, clock() - 1000)
    assert r.status_code == 401 and code(r) == "stale_timestamp"
    other = Device()
    import json
    raw = json.dumps(body).encode()
    h = other.headers("POST", "/v1/usage/consume", raw, clock())
    h["X-Device-Id"] = d.device_id
    r = client.post("/v1/usage/consume", content=raw, headers=h)
    assert r.status_code == 401 and code(r) == "invalid_signature"


def test_unsigned_request_rejected(client, issue, clock):
    r = client.post("/v1/usage/consume", json={"activation_id": "act_x", "request_id": rid(), "action": "generate"})
    assert r.status_code == 401


def test_body_validation(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    bad = [
        {"activation_id": act, "request_id": "short", "action": "generate"},
        {"activation_id": act, "request_id": "has spaces and ! not allowed", "action": "generate"},
        {"activation_id": act, "request_id": "x" * 65, "action": "generate"},
        {"activation_id": act, "request_id": rid(), "action": "delete_everything"},
        {"activation_id": act, "request_id": rid()},
    ]
    for body in bad:
        r = d.request(client, "POST", "/v1/usage/consume", body, clock())
        assert r.status_code == 422 and code(r) == "bad_request", body


def test_no_audit_rows_and_no_design_data_stored(client, issue, clock, conn):
    _, d, act, _ = activated(client, issue, clock)
    before = conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0]
    r = rid()
    consume(client, d, act, clock, request_id=r)
    refund(client, d, act, clock, r)
    assert conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0] == before
    cols = {c["name"] for c in conn.execute("PRAGMA table_info(generation_usage)")}
    assert cols == {"id", "license_id", "activation_id", "request_id", "usage_day", "action", "status",
                    "created_at", "refunded_at"}


def test_attempt_churn_is_capped(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    seen = None
    for _ in range(40):
        r = rid()
        c = consume(client, d, act, clock, request_id=r)
        if c.status_code != 200:
            seen = c
            break
        refund(client, d, act, clock, r)
    assert seen is not None and seen.status_code == 429 and code(seen) == "daily_limit_reached"


# ---- status summary -----------------------------------------------------------------------------------------
def test_status_includes_usage_summary(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    consume(client, d, act, clock)
    r = d.request(client, "GET", "/v1/status", None, clock(), params={"activation_id": act})
    assert r.json()["usage"] == {"limit": 2, "remaining": 1, "resets_at": RESETS_AT_ISO, "resets_at_ts": RESETS_AT_TS}


def test_status_usage_unlimited(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock, plan="workshop", days=30)
    r = d.request(client, "GET", "/v1/status", None, clock(), params={"activation_id": act})
    assert r.json()["usage"]["limit"] is None and r.json()["usage"]["remaining"] is None


# ---- concurrency --------------------------------------------------------------------------------------------
def test_parallel_consumes_never_exceed_limit(settings, clock):
    app = build_app(replace(settings, rate_limit_ip_per_min=10000), clock)
    conn = app.state.connect()
    cust = licenses.add_customer(conn, "C", "c@x.com", now=clock())
    key = licenses.issue_license(conn, settings, cust, "free", "monthly", clock() + 99999, clock())["key"]
    d = Device()
    with TestClient(app) as c0:
        act = d.activate(c0, key, clock()).json()["activation_id"]
    n = 10
    results, lock = [], threading.Lock()
    barrier = threading.Barrier(n)

    def worker():
        with TestClient(app) as c:
            barrier.wait()
            r = consume(c, d, act, clock)
        with lock:
            results.append(r.status_code)

    threads = [threading.Thread(target=worker) for _ in range(n)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(results) == [200] * 2 + [429] * (n - 2)
    assert conn.execute("SELECT COUNT(*) FROM generation_usage WHERE status='consumed'").fetchone()[0] == 2


# ---- sim client helpers -------------------------------------------------------------------------------------
def test_sim_client_consume_and_refund(client, issue, clock):
    key, _ = issue("free", 3650)
    sim = SimClient(TestClientTransport(client), clock)
    sim.refresh_keys()
    assert sim.activate(key) == ("ok", None)
    kind, data, err = sim.consume()
    assert kind == "ok" and data["remaining"] == 1
    rid1 = sim.store["last_usage_request_id"]
    assert sim.refund(rid1)[0] == "ok"
    sim.consume()
    sim.consume()
    kind, data, err = sim.consume()
    assert kind == "error" and err["code"] == "daily_limit_reached"
    assert sim.store.get("denied") is None  # quota exhaustion never invalidates the license


def test_admin_cli_issue_free_without_expires(settings, clock, conn):
    import io
    from app import admin
    licenses.add_customer(conn, "Free User", "f@example.com", now=clock())
    out, err = io.StringIO(), io.StringIO()
    rc = admin.main(["licenses", "issue", "--customer", "1", "--plan", "free", "--period", "monthly"],
                    settings=settings, now=clock(), out=out, err=err)
    assert rc == 0 and "LICENSE KEY" in out.getvalue(), err.getvalue()
    exp = conn.execute("SELECT expires_at FROM licenses WHERE plan_code='free'").fetchone()[0]
    assert exp >= clock() + 3650 * 86400
    rc = admin.main(["licenses", "issue", "--customer", "1", "--plan", "individual", "--period", "monthly"],
                    settings=settings, now=clock(), out=out, err=err)
    assert rc == 2 and "--expires" in err.getvalue()


# ---- CodeRabbit PR #4: remaining reflects the attempt cap, replay uses today, odd plan features -----------------
def _churn_to_cap(client, d, act, clock):
    for _ in range(20):  # limit 2 * ATTEMPT_FACTOR 10
        r = rid()
        assert consume(client, d, act, clock, request_id=r).status_code == 200
        last = refund(client, d, act, clock, r)
    return last


def test_remaining_is_zero_once_the_attempt_cap_is_reached(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    last = _churn_to_cap(client, d, act, clock)
    assert last.json()["remaining"] == 0
    st = d.request(client, "GET", "/v1/status", None, clock(), params={"activation_id": act})
    assert st.json()["usage"]["remaining"] == 0
    assert code(consume(client, d, act, clock)) == "daily_limit_reached"


def test_replay_on_a_later_day_reports_the_current_day(client, issue, clock):
    _, d, act, _ = activated(client, issue, clock)
    first = rid()
    consume(client, d, act, clock, request_id=first)
    consume(client, d, act, clock)
    clock.advance(SECONDS_TO_LOCAL_MIDNIGHT)  # next local day
    replay = consume(client, d, act, clock, request_id=first)
    st = d.request(client, "GET", "/v1/status", None, clock(), params={"activation_id": act})
    assert replay.status_code == 200
    assert replay.json()["remaining"] == st.json()["usage"]["remaining"] == 2


def test_non_object_plan_features_mean_no_quota(client, issue, clock, conn):
    licenses.upsert_plan(conn, "weird", "Weird", 1, "[]", clock())
    _, d, act, _ = activated(client, issue, clock, plan="weird", days=30)
    st = d.request(client, "GET", "/v1/status", None, clock(), params={"activation_id": act})
    assert st.status_code == 200 and st.json()["usage"]["limit"] is None
    assert consume(client, d, act, clock).json()["unlimited"] is True


def test_dtf_and_uniforms_share_free_quota_and_failed_sheet_can_be_refunded(client, issue, clock, conn):
    _, device, activation, _ = activated(client, issue, clock)
    assert consume(client, device, activation, clock).json()["remaining"] == 1

    sheet_id = rid()
    first = consume(client, device, activation, clock, request_id=sheet_id, action="generate_dtf")
    assert first.status_code == 200, first.text
    assert first.json()["remaining"] == 0
    permit = signing.verify_lease(first.json()["permit"], keyset(client))
    assert permit["purpose"] == "generate_dtf" and permit["request_id"] == sheet_id
    assert permit["iat"] == clock() and permit["exp"] == clock() + 90
    assert consume(client, device, activation, clock, request_id=sheet_id).status_code == 422
    replay = consume(client, device, activation, clock, request_id=sheet_id, action="generate_dtf")
    assert replay.status_code == 200 and replay.json()["remaining"] == 0

    denied = consume(client, device, activation, clock)
    assert denied.status_code == 429 and code(denied) == "daily_limit_reached"
    assert refund(client, device, activation, clock, sheet_id).json()["remaining"] == 1
    assert refund(client, device, activation, clock, sheet_id).json()["remaining"] == 1
    assert consume(client, device, activation, clock, action="generate_dtf").json()["remaining"] == 0
    assert conn.execute("SELECT COUNT(*) FROM generation_usage WHERE status='consumed'").fetchone()[0] == 2


def test_cancelling_unconfirmed_reservation_blocks_late_consume(client, issue, clock, conn):
    _, device, activation, _ = activated(client, issue, clock)
    delayed = rid()
    body = {"activation_id": activation, "request_id": delayed, "cancel_pending": True}
    for _ in range(2):
        cancelled = device.request(client, "POST", "/v1/usage/refund", body, clock())
        assert cancelled.status_code == 200, cancelled.text
        assert cancelled.json()["remaining"] == 2
    assert consume(client, device, activation, clock, action="generate_dtf").json()["remaining"] == 1
    late = consume(client, device, activation, clock, request_id=delayed, action="generate_dtf")
    assert late.status_code == 409 and code(late) == "request_refunded"
    assert conn.execute("SELECT COUNT(*) FROM generation_usage WHERE status='consumed'").fetchone()[0] == 1
