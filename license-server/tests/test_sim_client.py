import json
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app import signing
from tests.conftest import T0, Clock, build_app
from tests.sim_client import SimClient, TestClientTransport, unb64u, b64u

DAY = 86400


class World:
    """One server plus helpers to create simulated devices with their own clocks."""

    def __init__(self, client, clock):
        self.client, self.clock = client, clock

    def device(self, label="SIM-PC"):
        t = TestClientTransport(self.client)
        dclock = Clock(self.clock())
        sim = SimClient(t, dclock, label=label)
        sim.refresh_keys()
        return sim, t, dclock

    def tick(self, seconds, *dclocks):
        self.clock.advance(seconds)
        for d in dclocks:
            d.advance(seconds)


@pytest.fixture
def world(client, clock):
    return World(client, clock)


def test_activate_then_valid(world, issue):
    key, _ = issue()
    sim, _, _ = world.device()
    assert sim.evaluate().state == "unactivated"
    assert sim.activate(key) == ("ok", None)
    assert sim.evaluate().state == "valid"


def test_offline_cap_is_seven_days_then_blocked(world, issue):
    key, _ = issue(days=60)
    sim, t, dc = world.device()
    sim.activate(key)
    t.mode = "down"
    world.tick(3 * DAY, dc)
    assert sim.renew() == ("unavailable", None)
    assert sim.evaluate().state == "valid_offline"
    world.tick(4 * DAY - 1, dc)
    assert sim.evaluate().state == "valid_offline"
    world.tick(2, dc)
    st = sim.evaluate()
    assert st.state == "service_unavailable" and st.reason == "lease_expired"


def test_offline_never_beyond_license_expiry(world, issue):
    key, _ = issue(days=2)
    sim, t, dc = world.device()
    sim.activate(key)
    t.mode = "down"
    world.tick(2 * DAY - 10, dc)
    assert sim.evaluate().state == "valid_offline"
    world.tick(20, dc)
    assert sim.evaluate().state in ("service_unavailable", "expired")  # 7d window must not extend past 2d license


def test_tampered_lease_rejected(world, issue):
    key, _ = issue()
    sim, _, _ = world.device()
    sim.activate(key)
    p, s = sim.store["lease"].split(".")
    payload = json.loads(unb64u(p))
    payload["lease_expires_at"] += 365 * DAY
    sim.store["lease"] = b64u(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()) + "." + s
    st = sim.evaluate()
    assert st.state == "invalid" and st.reason == "bad_lease_signature"


def test_lease_bound_to_other_device_rejected(world, issue):
    key, _ = issue("workshop")
    a, _, _ = world.device("A")
    b, _, _ = world.device("B")
    a.activate(key)
    b.store["lease"] = a.store["lease"]
    b.store["activation_id"] = a.store["activation_id"]
    st = b.evaluate()
    assert st.state == "invalid" and st.reason == "device_mismatch"
    assert b.renew() == ("error", "activation_not_found")  # server also refuses
    assert b.evaluate().state == "invalid"


def test_copied_store_cannot_renew_without_private_key(world, issue):
    key, _ = issue("workshop")
    a, _, dc = world.device("A")
    a.activate(key)
    clone_store = {k: v for k, v in a.store.items() if k != "seed"}  # attacker lacks the key file
    thief = SimClient(TestClientTransport(world.client), dc, store=clone_store)
    assert thief.device_id != a.device_id
    assert thief.renew() == ("error", "activation_not_found")
    assert thief.evaluate().state == "invalid"


def test_outage_vs_invalid_classification(world, issue):
    key, _ = issue()
    sim, t, dc = world.device()
    sim.activate(key)
    for mode in ("down", "timeout", "5xx", "html"):
        t.mode = mode
        world.tick(60, dc)
        kind, _ = sim.renew()
        assert kind == "unavailable", mode
        assert sim.evaluate().state == "valid_offline", mode
        assert not sim.store.get("denied")
    t.mode = None
    assert sim.renew() == ("ok", None)
    assert sim.evaluate().state == "valid"


def test_revoked_is_invalid_only_after_server_says_so(world, issue, conn):
    key, lic = issue()
    sim, t, dc = world.device()
    sim.activate(key)
    conn.execute("UPDATE licenses SET status='revoked' WHERE public_id=?", (lic,))
    assert sim.evaluate().state == "valid"            # offline devices keep working until lease expiry
    world.tick(60, dc)
    assert sim.renew() == ("error", "license_revoked")
    assert sim.evaluate().state == "invalid"


def test_suspended_then_resumed(world, issue, conn):
    key, lic = issue()
    sim, _, dc = world.device()
    sim.activate(key)
    conn.execute("UPDATE licenses SET status='suspended' WHERE public_id=?", (lic,))
    assert sim.renew() == ("error", "license_suspended") and sim.evaluate().state == "invalid"
    conn.execute("UPDATE licenses SET status='active' WHERE public_id=?", (lic,))
    assert sim.renew() == ("ok", None) and sim.evaluate().state == "valid"


def test_expired_license_renew_marks_invalid(world, issue):
    key, _ = issue(days=2)
    sim, _, dc = world.device()
    sim.activate(key)
    world.tick(3 * DAY, dc)
    assert sim.renew() == ("error", "license_expired")
    assert sim.evaluate().state == "invalid"


def test_clock_rollback_large_requires_online_renewal(world, issue):
    key, _ = issue()
    sim, t, dc = world.device()
    sim.activate(key)
    world.tick(2 * DAY, dc)
    sim.renew()
    assert sim.evaluate().state == "valid"
    dc.advance(-3 * DAY)                                   # user rewinds the clock to stretch the lease
    st = sim.evaluate()
    assert st.state == "expired" and st.reason == "clock_rollback"
    assert sim.renew() == ("error", "stale_timestamp")     # server shows the real time
    assert "clock" in sim.evaluate().message.lower() and sim.evaluate().reason == "clock_rollback"
    dc.advance(3 * DAY)                                    # clock fixed
    assert sim.renew() == ("ok", None) and sim.evaluate().state == "valid"


def test_small_clock_step_back_detected_locally_and_by_server(world, issue):
    key, _ = issue()
    sim, _, dc = world.device()
    sim.activate(key)
    world.tick(600, dc)
    sim.renew()
    sim.evaluate()
    dc.advance(-120)
    assert sim.evaluate().reason == "clock_rollback"
    assert sim.renew() == ("error", "clock_rollback_detected")
    world.tick(180, dc)
    assert sim.renew() == ("ok", None) and sim.evaluate().state == "valid"


def test_transfer_between_devices(world, issue):
    key, _ = issue()
    a, _, _ = world.device("A")
    b, _, _ = world.device("B")
    assert a.activate(key) == ("ok", None)
    assert b.activate(key) == ("error", "device_limit_reached")
    assert a.deactivate() == ("ok", None) and a.evaluate().state == "unactivated"
    assert b.activate(key) == ("ok", None) and b.evaluate().state == "valid"


def test_key_rotation_old_lease_valid_until_expiry_new_lease_after(world, issue, settings, conn, clock):
    key, _ = issue()
    sim, _, dc = world.device()
    sim.activate(key)
    old_kid = json.loads(unb64u(sim.store["lease"].split(".")[0]))["kid"]
    new_kid = signing.generate_key(conn, settings.signing_key_dir, now=clock())
    signing.retire_key(conn, old_kid)
    assert sim.evaluate().state == "valid"                 # old lease still verifies with cached old key
    world.tick(60, dc)
    sim.renew()                                            # now signed by new kid; client fetches new key set
    assert json.loads(unb64u(sim.store["lease"].split(".")[0]))["kid"] == new_kid
    assert set(sim.store["keys"]) == {old_kid, new_kid}
    assert sim.evaluate().state == "valid"
    # a device that never saw the new key and is offline can still use its old lease
    fresh_store = dict(sim.store)
    assert old_kid in fresh_store["keys"]


def test_unknown_kid_without_keyset_is_invalid(world, issue):
    key, _ = issue()
    sim, _, _ = world.device()
    sim.activate(key)
    sim.store["keys"] = {}
    assert sim.evaluate().state == "invalid"
