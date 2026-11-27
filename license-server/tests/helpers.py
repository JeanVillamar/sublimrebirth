import hashlib
import json
import uuid

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.util import b64u_encode


def canonical_string(method, path, body: bytes, ts, nonce):
    return f"{method}\n{path}\n{hashlib.sha256(body).hexdigest()}\n{ts}\n{nonce}"


class Device:
    """Test-side device identity: Ed25519 keypair + request signing."""

    def __init__(self, label="PC-1"):
        self.priv = Ed25519PrivateKey.generate()
        raw = self.priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        self.pub = b64u_encode(raw)
        self.device_id = hashlib.sha256(raw).hexdigest()
        self.label = label

    def headers(self, method, path, body: bytes, ts, nonce=None):
        nonce = nonce or uuid.uuid4().hex
        sig = self.priv.sign(canonical_string(method, path, body, ts, nonce).encode())
        return {"X-Device-Id": self.device_id, "X-Timestamp": str(ts), "X-Nonce": nonce,
                "X-Signature": b64u_encode(sig), "Content-Type": "application/json"}

    def request(self, client, method, path, payload, ts, nonce=None, params=None):
        body = b"" if payload is None else json.dumps(payload).encode()
        h = self.headers(method, path, body, ts, nonce)
        return client.request(method, path, content=body, headers=h, params=params)

    def activate(self, client, key, ts, request_id=None, nonce=None):
        return self.request(client, "POST", "/v1/activate", {
            "license_key": key, "device_pub": self.pub, "device_label": self.label,
            "app_version": "0.9.1", "request_id": request_id or uuid.uuid4().hex}, ts, nonce)
