import base64
import hashlib
import hmac
import json
import uuid

from conftest import WEBHOOK_SECRET

URL = "/v1/webhooks/polar"


def sign(body: bytes, wid: str, ts: int, secret: str = WEBHOOK_SECRET, legacy: bool = False) -> str:
    key = secret.encode() if legacy else base64.b64decode(secret.removeprefix("whsec_"))
    mac = hmac.new(key, f"{wid}.{ts}.".encode() + body, hashlib.sha256).digest()
    return "v1," + base64.b64encode(mac).decode()


def order_event(order_id="ord_1", product="prod_ind_month", checkout="chk_secret_value_123", sub=None,
                email="buyer@example.com", name="Ana Compradora", amount=999, currency="usd",
                reason="purchase", period_end=None, etype="order.paid", interval=None, created_at=None):
    data = {"id": order_id, "product_id": product, "checkout_id": checkout, "subscription_id": sub,
            "billing_reason": reason, "total_amount": amount, "currency": currency, "status": "paid", "paid": True,
            "customer": {"email": email, "name": name}}
    if created_at:
        data["created_at"] = created_at
    if period_end or interval:
        data["subscription"] = {"id": sub, "current_period_end": period_end, "recurring_interval": interval}
    return {"type": etype, "timestamp": "2026-12-08T00:00:00Z", "data": data}


def post_event(client, clock, event, wid=None, ts=None, secret=WEBHOOK_SECRET, legacy=False):
    body = json.dumps(event).encode()
    wid = wid or "msg_" + uuid.uuid4().hex
    ts = clock() if ts is None else ts
    headers = {"webhook-id": wid, "webhook-timestamp": str(ts), "webhook-signature": sign(body, wid, ts, secret, legacy),
               "content-type": "application/json"}
    return client.post(URL, content=body, headers=headers)


def sub_event(etype, sub="sub_1", product="prod_ind_month", email="buyer@example.com"):
    return {"type": etype, "timestamp": "2026-12-08T00:00:00Z",
            "data": {"id": sub, "product_id": product, "customer": {"email": email}}}
