import json
import logging
from datetime import datetime, timezone

import pytest

from payments_helpers import URL, order_event, post_event, sign, sub_event
from conftest import T0

GRACE = 3 * 86400


def licenses_of(conn):
    return conn.execute("SELECT * FROM licenses ORDER BY id").fetchall()


def test_valid_signature_accepted_and_invalid_rejected(pay_client, clock):
    assert post_event(pay_client, clock, order_event()).status_code == 200
    r = post_event(pay_client, clock, order_event(order_id="ord_x"), secret="whsec_" + "QUJDREVGR0hJSktMTU5PUA==")
    assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_signature"


def test_legacy_polar_hmac_scheme_also_accepted(pay_client, clock):
    assert post_event(pay_client, clock, order_event(), legacy=True).status_code == 200


def test_missing_headers_and_tampered_body_rejected(pay_client, clock):
    assert pay_client.post(URL, content=b"{}").status_code == 401
    body = json.dumps(order_event()).encode()
    sig = sign(body, "msg_1", clock())
    r = pay_client.post(URL, content=body + b" ", headers={
        "webhook-id": "msg_1", "webhook-timestamp": str(clock()), "webhook-signature": sig})
    assert r.status_code == 401


def test_multiple_signatures_in_header(pay_client, clock):
    body = json.dumps(order_event()).encode()
    good = sign(body, "msg_m", clock())
    r = pay_client.post(URL, content=body, headers={
        "webhook-id": "msg_m", "webhook-timestamp": str(clock()),
        "webhook-signature": f"v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= {good}"})
    assert r.status_code == 200


def test_stale_and_future_timestamps_rejected(pay_client, clock):
    for ts in (clock() - 301, clock() + 301):
        r = post_event(pay_client, clock, order_event(), ts=ts)
        assert r.status_code == 401 and r.json()["error"]["code"] == "stale_timestamp"
    assert post_event(pay_client, clock, order_event(), ts=clock() - 299).status_code == 200


def test_replayed_webhook_id_is_not_processed_twice(pay_client, pay_conn, clock):
    ev = order_event()
    assert post_event(pay_client, clock, ev, wid="msg_dup").json()["status"] == "fulfilled"
    r = post_event(pay_client, clock, ev, wid="msg_dup")
    assert r.status_code == 200 and r.json()["status"] == "duplicate"
    assert len(licenses_of(pay_conn)) == 1


def test_disabled_polar_hides_the_endpoint(app, clock):
    from fastapi.testclient import TestClient
    with TestClient(app) as c:
        assert post_event(c, clock, order_event()).status_code == 404


def test_one_time_order_issues_license_payment_and_claim(pay_client, pay_conn, clock):
    r = post_event(pay_client, clock, order_event(product="prod_ind_year_once", amount=9990, order_id="ord_y"))
    assert r.status_code == 200
    lic = licenses_of(pay_conn)
    assert len(lic) == 1 and lic[0]["plan_code"] == "individual" and lic[0]["period"] == "annual"
    assert lic[0]["status"] == "active" and lic[0]["expires_at"] == T0 + 365 * 86400 + GRACE
    cust = pay_conn.execute("SELECT * FROM customers").fetchone()
    assert cust["email"] == "buyer@example.com" and cust["name"] == "Ana Compradora"
    pay = pay_conn.execute("SELECT * FROM payments").fetchone()
    assert (pay["amount_text"], pay["currency"], pay["reference"], pay["verified_by"], pay["period"]) == \
           ("99.90", "USD", "ord_y", "polar", "annual")
    assert pay_conn.execute("SELECT COUNT(*) FROM checkout_claims WHERE key_enc IS NOT NULL").fetchone()[0] == 1


def test_subscription_order_uses_period_end_plus_grace(pay_client, pay_conn, clock):
    end = datetime.fromtimestamp(T0 + 31 * 86400, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000000Z")
    post_event(pay_client, clock, order_event(sub="sub_1", reason="subscription_create", period_end=end))
    lic = licenses_of(pay_conn)[0]
    assert lic["period"] == "monthly" and lic["expires_at"] == T0 + 31 * 86400 + GRACE


def test_order_is_idempotent_by_order_id_even_with_new_webhook_id(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="ord_same"))
    r = post_event(pay_client, clock, order_event(order_id="ord_same"))
    assert r.status_code == 200 and r.json()["status"] == "duplicate_order"
    assert len(licenses_of(pay_conn)) == 1
    assert pay_conn.execute("SELECT COUNT(*) FROM payments").fetchone()[0] == 1


def test_same_email_reuses_customer_across_products(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", checkout="c1"))
    post_event(pay_client, clock, order_event(order_id="o2", checkout="c2", product="prod_shop_month", sub="sub_2",
                                              email="BUYER@example.com"))
    assert pay_conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0] == 1
    assert [l["plan_code"] for l in licenses_of(pay_conn)] == ["individual", "workshop"]


def test_renewal_extends_existing_license_without_new_key(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1", reason="subscription_create"))
    first = licenses_of(pay_conn)[0]
    clock.advance(30 * 86400)
    end = datetime.fromtimestamp(clock() + 31 * 86400, timezone.utc).isoformat().replace("+00:00", "Z")
    r = post_event(pay_client, clock, order_event(order_id="o2", checkout=None, sub="sub_1",
                                                  reason="subscription_cycle", period_end=end))
    assert r.json()["status"] == "renewed"
    lic = licenses_of(pay_conn)
    assert len(lic) == 1 and lic[0]["key_hash"] == first["key_hash"]
    assert lic[0]["expires_at"] == clock() + 31 * 86400 + GRACE
    assert pay_conn.execute("SELECT COUNT(*) FROM payments").fetchone()[0] == 2


def test_renewal_without_period_end_adds_one_period(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1"))
    exp1 = licenses_of(pay_conn)[0]["expires_at"]
    clock.advance(10 * 86400)
    post_event(pay_client, clock, order_event(order_id="o2", checkout=None, sub="sub_1", reason="subscription_cycle"))
    assert licenses_of(pay_conn)[0]["expires_at"] == exp1 + 30 * 86400


def test_lapsed_renewal_restarts_from_now(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1"))
    clock.advance(90 * 86400)
    post_event(pay_client, clock, order_event(order_id="o2", checkout=None, sub="sub_1", reason="subscription_cycle"))
    assert licenses_of(pay_conn)[0]["expires_at"] == clock() + GRACE + 30 * 86400


def test_refund_revokes_license_and_destroys_claim(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1"))
    r = post_event(pay_client, clock, order_event(order_id="o1", etype="order.refunded", sub="sub_1"))
    assert r.json()["status"] == "revoked"
    assert licenses_of(pay_conn)[0]["status"] == "revoked"
    assert pay_conn.execute("SELECT COUNT(*) FROM checkout_claims WHERE key_enc IS NOT NULL").fetchone()[0] == 0
    # repeated delivery is harmless
    assert post_event(pay_client, clock, order_event(order_id="o1", etype="order.refunded")).status_code == 200


def test_subscription_revoked_suspends_canceled_changes_nothing(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1"))
    assert post_event(pay_client, clock, sub_event("subscription.canceled")).status_code == 200
    assert licenses_of(pay_conn)[0]["status"] == "active"
    assert post_event(pay_client, clock, sub_event("subscription.revoked")).json()["status"] == "suspended"
    assert licenses_of(pay_conn)[0]["status"] == "suspended"


def test_unrelated_events_are_acknowledged(pay_client, clock):
    for t in ("order.created", "subscription.active", "customer.updated", "checkout.created"):
        r = post_event(pay_client, clock, order_event(etype=t))
        assert r.status_code == 200 and r.json()["status"] == "ignored"


def test_unmapped_product_fails_so_polar_retries_and_is_audited(pay_client, pay_conn, clock):
    r = post_event(pay_client, clock, order_event(product="prod_unknown"), wid="msg_unmapped")
    assert r.status_code == 422
    assert licenses_of(pay_conn) == []
    assert pay_conn.execute("SELECT COUNT(*) FROM polar_webhook_events").fetchone()[0] == 0  # redelivery can succeed
    assert pay_conn.execute("SELECT COUNT(*) FROM audit_log WHERE action='polar.unmapped_product'").fetchone()[0] == 1


def test_order_without_email_rejected(pay_client, clock):
    assert post_event(pay_client, clock, order_event(email="")).status_code == 422


def test_audit_and_logs_never_contain_the_key_or_full_checkout_id(pay_client, pay_conn, clock, caplog):
    caplog.set_level(logging.DEBUG)
    post_event(pay_client, clock, order_event(checkout="chk_secret_value_123"))
    rows = pay_conn.execute("SELECT action, detail_json FROM audit_log").fetchall()
    assert any(r["action"] == "polar.order_fulfilled" for r in rows)
    dump = json.dumps([tuple(r) for r in rows]) + caplog.text
    assert "chk_secret_value_123" not in dump and "SUBF-" not in dump.replace("SUBF-…", "")


# ---- billing period comes from Polar's subscription, not only from the product map --------------------------
def _audit(conn, action):
    return conn.execute("SELECT * FROM audit_log WHERE action=?", (action,)).fetchall()


def test_polar_interval_overrides_a_wrong_product_map_and_is_audited(pay_client, pay_conn, clock, caplog):
    # prod_ind_month is mapped as "month", but Polar says this subscription bills yearly (map mistake).
    end = datetime.fromtimestamp(T0 + 365 * 86400, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000000Z")
    with caplog.at_level(logging.WARNING, logger="license.polar"):
        r = post_event(pay_client, clock, order_event(order_id="o_mm", sub="sub_mm", period_end=end, interval="year",
                                                      reason="subscription_create"))
    assert r.status_code == 200
    assert licenses_of(pay_conn)[0]["period"] == "annual"
    assert pay_conn.execute("SELECT period FROM payments").fetchone()[0] == "annual"
    rows = _audit(pay_conn, "polar.period_mismatch")
    assert len(rows) == 1 and rows[0]["entity_id"] == "o_mm"
    detail = json.loads(rows[0]["detail_json"])
    assert detail == {"map_period": "monthly", "polar_period": "annual", "product_id": "prod_ind_month"}
    assert any("period" in m and "o_mm" in m for m in caplog.messages)
    assert "buyer@example.com" not in caplog.text and "buyer@example.com" not in rows[0]["detail_json"]


def test_mismatch_without_period_end_uses_polar_interval_duration(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o_mm2", sub="sub_mm2", interval="year"))
    assert licenses_of(pay_conn)[0]["expires_at"] == T0 + 365 * 86400 + GRACE


def test_matching_interval_writes_no_mismatch_audit(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o_ok", sub="sub_ok", interval="month"))
    assert licenses_of(pay_conn)[0]["period"] == "monthly"
    assert _audit(pay_conn, "polar.period_mismatch") == []


def test_unknown_interval_falls_back_to_the_map(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o_u", sub="sub_u", interval="week"))
    assert licenses_of(pay_conn)[0]["period"] == "monthly"
    assert _audit(pay_conn, "polar.period_mismatch") == []


def test_one_time_product_keeps_using_the_map(pay_client, pay_conn, clock):
    # A one-time order has no subscription interval; even a stray one must not override the map.
    ev = order_event(product="prod_ind_year_once", order_id="o_ot", interval="month")
    post_event(pay_client, clock, ev)
    assert licenses_of(pay_conn)[0]["period"] == "annual"
    assert _audit(pay_conn, "polar.period_mismatch") == []


def test_renewal_with_polar_interval_updates_license_period(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_r", interval="year"))
    clock.advance(10 * 86400)
    post_event(pay_client, clock, order_event(order_id="o2", checkout=None, sub="sub_r", interval="year",
                                              reason="subscription_cycle"))
    assert licenses_of(pay_conn)[0]["period"] == "annual"
    assert len(_audit(pay_conn, "polar.period_mismatch")) == 2


# ---- out-of-order delivery (CodeRabbit PR #4) ------------------------------------------------------------------
def test_older_paid_order_does_not_downgrade_a_newer_plan(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o2", product="prod_shop_month", sub="sub_1",
                                              created_at="2026-12-08T10:00:00Z"))
    post_event(pay_client, clock, order_event(order_id="o1", checkout=None, product="prod_ind_month", sub="sub_1",
                                              created_at="2026-12-08T09:00:00Z"))
    lic = licenses_of(pay_conn)
    assert len(lic) == 1 and lic[0]["plan_code"] == "workshop"
    assert pay_conn.execute("SELECT COUNT(*) FROM polar_orders WHERE status='paid'").fetchone()[0] == 2
    assert pay_conn.execute("SELECT COUNT(*) FROM payments").fetchone()[0] == 2


def test_newer_paid_order_still_upgrades_the_plan(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", product="prod_ind_month", sub="sub_1",
                                              created_at="2026-12-08T09:00:00Z"))
    post_event(pay_client, clock, order_event(order_id="o2", checkout=None, product="prod_shop_month", sub="sub_1",
                                              created_at="2026-12-08T10:00:00Z"))
    assert licenses_of(pay_conn)[0]["plan_code"] == "workshop"


def test_refund_before_paid_leaves_the_license_revoked(pay_client, pay_conn, clock):
    r = post_event(pay_client, clock, order_event(order_id="o1", etype="order.refunded", sub="sub_1"))
    assert r.status_code == 200 and r.json()["status"] == "recorded"
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1"))
    assert licenses_of(pay_conn)[0]["status"] == "revoked"
    assert pay_conn.execute("SELECT status FROM polar_orders WHERE order_id='o1'").fetchone()[0] == "refunded"
    assert pay_conn.execute("SELECT COUNT(*) FROM checkout_claims WHERE key_enc IS NOT NULL").fetchone()[0] == 0


def test_refund_before_paid_renewal_does_not_extend_the_license(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1"))
    exp = licenses_of(pay_conn)[0]["expires_at"]
    post_event(pay_client, clock, order_event(order_id="o2", etype="order.refunded", sub="sub_1"))
    post_event(pay_client, clock, order_event(order_id="o2", checkout=None, sub="sub_1", reason="subscription_cycle"))
    assert licenses_of(pay_conn)[0]["expires_at"] == exp


def test_refund_before_paid_renewal_revokes_the_license_like_a_normal_refund(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1"))
    post_event(pay_client, clock, order_event(order_id="o2", etype="order.refunded", sub="sub_1"))
    post_event(pay_client, clock, order_event(order_id="o2", checkout=None, sub="sub_1", reason="subscription_cycle"))
    assert licenses_of(pay_conn)[0]["status"] == "revoked"
    assert pay_conn.execute("SELECT status FROM polar_orders WHERE order_id='o2'").fetchone()[0] == "refunded"
    rows = pay_conn.execute("SELECT detail_json FROM audit_log WHERE action='license.revoke'").fetchall()
    assert len(rows) == 1 and "o2" in rows[0][0]


def test_subscription_revoked_before_first_paid_suspends_the_new_license(pay_client, pay_conn, clock):
    r = post_event(pay_client, clock, sub_event("subscription.revoked", sub="sub_9"))
    assert r.status_code == 200 and r.json()["status"] == "recorded"
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_9"))
    assert licenses_of(pay_conn)[0]["status"] == "suspended"


# ---- terminal subscriptions and timestamp precision (CodeRabbit PR #4, second round) ---------------------------
def _active_licenses(conn):
    return conn.execute("SELECT COUNT(*) FROM licenses WHERE status='active'").fetchone()[0]


def _keys_revealable(conn):
    return conn.execute("SELECT COUNT(*) FROM checkout_claims WHERE key_enc IS NOT NULL").fetchone()[0]


def test_late_paid_order_after_an_early_refund_does_not_create_a_second_license(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o2", etype="order.refunded", sub="sub_1"))
    post_event(pay_client, clock, order_event(order_id="o2", checkout="chk_two", sub="sub_1", reason="subscription_cycle"))
    post_event(pay_client, clock, order_event(order_id="o1", checkout="chk_one", sub="sub_1",
                                              reason="subscription_create"))
    assert len(licenses_of(pay_conn)) == 1 and _active_licenses(pay_conn) == 0
    assert licenses_of(pay_conn)[0]["status"] == "revoked"
    assert _keys_revealable(pay_conn) == 0


def test_late_paid_order_after_a_refund_of_a_known_order_stays_revoked(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1"))
    post_event(pay_client, clock, order_event(order_id="o1", etype="order.refunded", sub="sub_1"))
    post_event(pay_client, clock, order_event(order_id="o2", checkout="chk_two", sub="sub_1", reason="subscription_cycle"))
    assert len(licenses_of(pay_conn)) == 1 and licenses_of(pay_conn)[0]["status"] == "revoked"
    assert _keys_revealable(pay_conn) == 0


def test_late_paid_order_after_subscription_revoked_with_existing_rows_creates_no_active_license(
        pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o2", sub="sub_1", checkout="chk_two"))
    post_event(pay_client, clock, sub_event("subscription.revoked", sub="sub_1"))
    post_event(pay_client, clock, order_event(order_id="o1", checkout="chk_one", sub="sub_1"))
    assert len(licenses_of(pay_conn)) == 1 and _active_licenses(pay_conn) == 0
    assert pay_conn.execute("SELECT COUNT(*) FROM checkout_claims WHERE order_id='o1' AND key_enc IS NOT NULL"
                            ).fetchone()[0] == 0


def test_a_new_subscription_for_the_same_customer_still_gets_a_fresh_license(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", sub="sub_1"))
    post_event(pay_client, clock, order_event(order_id="o1", etype="order.refunded", sub="sub_1"))
    post_event(pay_client, clock, order_event(order_id="o9", checkout="chk_new", sub="sub_2"))
    assert len(licenses_of(pay_conn)) == 2 and _active_licenses(pay_conn) == 1
    assert _keys_revealable(pay_conn) == 1


def test_source_ts_keeps_fractional_seconds(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o1", created_at="2026-12-08T10:00:00.250000Z"))
    post_event(pay_client, clock, order_event(order_id="o2", created_at="2026-12-08T10:00:00.750000Z"))
    ts = [r[0] for r in pay_conn.execute("SELECT source_ts FROM polar_orders ORDER BY order_id")]
    assert ts[1] - ts[0] == 500_000


def test_older_order_in_the_same_second_does_not_downgrade_the_plan(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o2", product="prod_shop_month", sub="sub_1",
                                              created_at="2026-12-08T10:00:00.900000Z"))
    post_event(pay_client, clock, order_event(order_id="o1", checkout=None, product="prod_ind_month", sub="sub_1",
                                              created_at="2026-12-08T10:00:00.100000Z"))
    assert licenses_of(pay_conn)[0]["plan_code"] == "workshop"


def test_equal_timestamps_break_the_tie_by_order_id_whatever_the_arrival_order(pay_client, pay_conn, clock):
    same = "2026-12-08T10:00:00Z"
    post_event(pay_client, clock, order_event(order_id="o2", product="prod_shop_month", sub="sub_1", created_at=same))
    post_event(pay_client, clock, order_event(order_id="o1", checkout=None, product="prod_ind_month", sub="sub_1",
                                              created_at=same))
    assert licenses_of(pay_conn)[0]["plan_code"] == "workshop"  # o2 > o1, so o1 is the older one


def test_legacy_rows_without_source_ts_fall_back_to_their_receipt_time(pay_client, pay_conn, clock):
    post_event(pay_client, clock, order_event(order_id="o2", product="prod_shop_month", sub="sub_1"))
    pay_conn.execute("UPDATE polar_orders SET source_ts=NULL")  # a row stored before migration 005
    pay_conn.commit()
    clock.advance(60)
    post_event(pay_client, clock, order_event(order_id="o1", checkout=None, product="prod_ind_month", sub="sub_1",
                                              created_at="2020-01-01T00:00:00Z"))
    assert licenses_of(pay_conn)[0]["plan_code"] == "workshop"
