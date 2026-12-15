"""Simulated SublimRebirth client: reference implementation of the client-side licensing rules.

It owns a device Ed25519 keypair, signs requests (proof of possession), verifies leases against the
published key set, and runs the offline/online state machine:

  unactivated | valid | valid_offline | expired | invalid | service_unavailable

Classification rule (see docs/API.md): ONLY a well-formed JSON error with a stable code and a 4xx status
means the server said "no". Network errors, timeouts, 5xx and non-JSON bodies are "service unavailable"
and never revoke or block anything before the lease expires.
"""
from __future__ import annotations

import base64
import hashlib
import json
import uuid
from dataclasses import dataclass

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app import signing

# Codes that mean the license/activation itself is no good (client must stop trusting the stored lease).
DENY_CODES = {"license_revoked", "license_suspended", "license_expired", "activation_not_found", "invalid_license"}
# Well-formed but transient / clock related: keep the local lease, tell the user.
RETRY_CODES = {"stale_timestamp", "clock_rollback_detected", "replayed_nonce", "rate_limited", "invalid_signature",
               "bad_request", "device_limit_reached", "daily_limit_reached", "refund_window_expired",
               "request_refunded", "usage_not_found"}
RENEW_INTERVAL = 24 * 3600
LOCAL_TOLERANCE = 60      # seconds the local clock may step back before we call it a rollback
SERVER_TOLERANCE = 300    # tolerated difference between device clock and server_time


class TransportError(Exception):
    """Network failure / timeout (no HTTP response)."""


def b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def unb64u(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


class TestClientTransport:
    """Adapts a Starlette TestClient to the (status, headers, body) transport contract."""
    __test__ = False

    def __init__(self, client):
        self.client = client
        self.mode = None  # None | down | 5xx | html | timeout

    def send(self, method, path, headers, body, params=None):
        if self.mode in ("down", "timeout"):
            raise TransportError(self.mode)
        if self.mode == "5xx":
            return 503, {}, b'{"error":{"code":"server_error","message":"x"}}'
        if self.mode == "html":
            return 200, {}, b"<html>captive portal</html>"
        r = self.client.request(method, path, content=body, headers=headers, params=params)
        return r.status_code, dict(r.headers), r.content


@dataclass
class Status:
    state: str
    reason: str = ""
    message: str = ""


class SimClient:
    def __init__(self, transport, now, store=None, app_version="0.9.1", label="SIM-PC"):
        self.t = transport
        self.now = now              # callable -> device clock (epoch seconds)
        self.store = store if store is not None else {}
        self.app_version = app_version
        self.label = label
        if "seed" not in self.store:
            priv = Ed25519PrivateKey.generate()
            self.store["seed"] = b64u(priv.private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw,
                                                         serialization.NoEncryption()))
        self.priv = Ed25519PrivateKey.from_private_bytes(unb64u(self.store["seed"]))
        raw = self.priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        self.pub = b64u(raw)
        self.device_id = hashlib.sha256(raw).hexdigest()

    # ---- transport + classification -------------------------------------------------
    def _signed(self, method, path, payload=None, params=None):
        body = b"" if payload is None else json.dumps(payload).encode()
        ts, nonce = str(int(self.now())), uuid.uuid4().hex
        msg = f"{method}\n{path}\n{hashlib.sha256(body).hexdigest()}\n{ts}\n{nonce}".encode()
        headers = {"X-Device-Id": self.device_id, "X-Timestamp": ts, "X-Nonce": nonce,
                   "X-Signature": b64u(self.priv.sign(msg)), "Content-Type": "application/json"}
        try:
            status, _, raw = self.t.send(method, path, headers, body, params)
        except (TransportError, OSError, TimeoutError):
            return "unavailable", None, None
        return self._classify(status, raw)

    @staticmethod
    def _classify(status, raw):
        if status >= 500:
            return "unavailable", None, None
        try:
            data = json.loads(raw)
        except ValueError:
            return "unavailable", None, None
        if not isinstance(data, dict):
            return "unavailable", None, None
        if 200 <= status < 300:
            return "ok", data, None
        err = data.get("error")
        if isinstance(err, dict) and isinstance(err.get("code"), str) and 400 <= status < 500:
            return "error", data, err
        return "unavailable", None, None

    # ---- key set ----------------------------------------------------------------------
    def refresh_keys(self):
        try:
            status, _, raw = self.t.send("GET", "/v1/keys", {}, b"")
            if status == 200:
                self.store["keys"] = {k["kid"]: k["public_key"] for k in json.loads(raw)["keys"]}
                return True
        except (TransportError, OSError, ValueError, KeyError):
            pass
        return False

    # ---- operations -------------------------------------------------------------------
    def _record(self, kind, data, err):
        self.store["last_attempt"] = kind
        if kind == "ok":
            self.store["denied"] = None
            self.store["clock_message"] = None
            self.store["lease"] = data["lease"]
            self.store["activation_id"] = data["activation_id"]
            self.store["last_seen_server_time"] = max(self.store.get("last_seen_server_time", 0), data["server_time"])
            self.store["last_local_time"] = int(self.now())
            self.store["last_renew_ok_at"] = int(self.now())
            kid = json.loads(unb64u(data["lease"].split(".")[0])).get("kid")
            if kid not in self.store.get("keys", {}):
                self.refresh_keys()
        elif kind == "error":
            code = err["code"]
            if code in DENY_CODES:
                self.store["denied"] = code
            if code in ("stale_timestamp", "clock_rollback_detected"):
                self.store["clock_message"] = "Fix the computer clock and retry (server time %s)." % err.get("server_time")
            if "server_time" in err:
                self.store["last_seen_server_time"] = max(self.store.get("last_seen_server_time", 0), err["server_time"])

    def activate(self, license_key):
        kind, data, err = self._signed("POST", "/v1/activate", {
            "license_key": license_key, "device_pub": self.pub, "device_label": self.label,
            "app_version": self.app_version, "request_id": self.store.setdefault("request_id", uuid.uuid4().hex)})
        self._record(kind, data, err)
        return kind, (err or {}).get("code")

    def renew(self):
        if not self.store.get("activation_id"):
            return "error", "activation_not_found"
        kind, data, err = self._signed("POST", "/v1/renew", {"activation_id": self.store["activation_id"]})
        self._record(kind, data, err)
        return kind, (err or {}).get("code")

    def deactivate(self):
        kind, data, err = self._signed("POST", "/v1/deactivate", {"activation_id": self.store.get("activation_id", "x")})
        if kind == "ok":
            for k in ("lease", "activation_id", "denied"):
                self.store.pop(k, None)
        return kind, (err or {}).get("code")

    def consume(self, action="generate", request_id=None):
        """Spend one daily generation. Returns (kind, data, err); quota errors never invalidate the license."""
        rid = request_id or uuid.uuid4().hex
        self.store["last_usage_request_id"] = rid
        kind, data, err = self._signed("POST", "/v1/usage/consume", {
            "activation_id": self.store.get("activation_id", "x"), "request_id": rid, "action": action})
        if kind == "error" and err["code"] in DENY_CODES:
            self.store["denied"] = err["code"]
        return kind, data, err

    def refund(self, request_id):
        kind, data, err = self._signed("POST", "/v1/usage/refund", {
            "activation_id": self.store.get("activation_id", "x"), "request_id": request_id})
        if kind == "error" and err["code"] in DENY_CODES:
            self.store["denied"] = err["code"]
        return kind, data, err

    # ---- state machine ----------------------------------------------------------------
    def evaluate(self) -> Status:
        s, now = self.store, int(self.now())
        if s.get("denied"):
            return Status("invalid", s["denied"], "The license service rejected this license.")
        if not s.get("lease"):
            return Status("unactivated")
        try:
            lease = signing.verify_lease(s["lease"], s.get("keys", {}))
        except signing.LeaseError:
            return Status("invalid", "bad_lease_signature", "Stored license data was modified or is unreadable.")
        if lease.get("device_id") != self.device_id:
            return Status("invalid", "device_mismatch", "This license file belongs to another device.")
        if lease.get("status") != "active" or lease.get("v") != 1:
            return Status("invalid", "bad_lease_content")
        # clock rollback: local time must never be earlier than what we already saw
        floor_local = s.get("last_local_time", 0) - LOCAL_TOLERANCE
        floor_server = max(lease["issued_at"], s.get("last_seen_server_time", 0)) - SERVER_TOLERANCE
        if now < floor_local or now < floor_server or now < lease["not_before"] - SERVER_TOLERANCE:
            return Status("expired", "clock_rollback",
                          s.get("clock_message") or "System clock moved backwards; connect to renew your license.")
        s["last_local_time"] = max(s.get("last_local_time", 0), now)
        expires = min(lease["lease_expires_at"], lease["license_expires_at"])
        if now >= expires:
            if s.get("last_attempt") == "unavailable":
                return Status("service_unavailable", "lease_expired",
                              "Could not reach the license service and the offline period ended.")
            return Status("expired", "lease_expired", "License needs renewal.")
        if s.get("last_attempt") == "unavailable" or now - s.get("last_renew_ok_at", 0) >= RENEW_INTERVAL:
            return Status("valid_offline", "", "Running on the offline period.")
        return Status("valid")
