#!/usr/bin/env python3
"""Remote smoke test for the SublimRebirth license server (stdlib + `cryptography` only).

Run it inside the runtime image, so nothing is installed on the host:

  docker compose run --rm --entrypoint python admin scripts/smoke_remote.py \
      --base-url https://host.example --license-key SUBF-XXXX-XXXX-XXXX-XXXX

The key may also come from the SMOKE_LICENSE_KEY env var (keeps it out of shell history).
It uses an ephemeral in-memory device keypair, always tries to deactivate (frees the seat) and never prints the
full license key or lease token. Exit code 0 only if every step passed.

The canonical request string below MUST stay identical to app/security.py:canonical_string.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

SERVICE_UNAVAILABLE = "service_unavailable"


def b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def unb64u(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def canonical_string(method: str, path: str, body: bytes, ts: str, nonce: str) -> bytes:
    return f"{method}\n{path}\n{hashlib.sha256(body).hexdigest()}\n{ts}\n{nonce}".encode()


def mask_key(key: str) -> str:
    key = (key or "").strip()
    return f"{key[:4]}-****-****-****-{key[-4:]}" if len(key) >= 8 else "****"


class Unavailable(Exception):
    """Network error, timeout, 5xx or a non-JSON body: the service did not give a usable answer."""


class ApiError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status, self.code = status, code


class Http:
    def __init__(self, base_url, timeout=10.0):
        self.base = base_url.rstrip("/")
        self.timeout = timeout

    def request(self, method, path, headers=None, body=b"", query=""):
        req = urllib.request.Request(self.base + path + query, data=body if method != "GET" else None,
                                     method=method, headers=headers or {})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                status, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, raw = e.code, e.read()
        except (urllib.error.URLError, OSError, TimeoutError, ValueError) as e:
            raise Unavailable(type(e).__name__) from None
        if status >= 500:
            raise Unavailable(f"http_{status}")
        try:
            data = json.loads(raw)
        except ValueError:
            raise Unavailable("non_json_response") from None
        if not isinstance(data, dict):
            raise Unavailable("unexpected_body")
        if 200 <= status < 300:
            return data
        err = data.get("error")
        if isinstance(err, dict) and isinstance(err.get("code"), str):
            raise ApiError(status, err["code"])
        raise Unavailable(f"http_{status}")


class Device:
    """Ephemeral device identity; never written to disk."""

    def __init__(self):
        self.priv = Ed25519PrivateKey.generate()
        raw = self.priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        self.pub = b64u(raw)
        self.device_id = hashlib.sha256(raw).hexdigest()

    def signed(self, http, method, path, payload=None, query=""):
        body = b"" if payload is None else json.dumps(payload).encode()
        ts, nonce = str(int(time.time())), uuid.uuid4().hex
        headers = {"X-Device-Id": self.device_id, "X-Timestamp": ts, "X-Nonce": nonce,
                   "X-Signature": b64u(self.priv.sign(canonical_string(method, path, body, ts, nonce))),
                   "Content-Type": "application/json"}
        return http.request(method, path, headers, body, query)


def check_lease(token, keys, device_id, now=None):
    """Return (ok, detail): signature against published keys (kid lookup), device binding, expiry."""
    try:
        head, sig = token.split(".")
        raw = unb64u(head)
        payload = json.loads(raw)
        pub = keys.get(payload.get("kid"))
        if pub is None:
            return False, "lease kid not in published keys"
        Ed25519PublicKey.from_public_bytes(unb64u(pub)).verify(unb64u(sig), raw)
    except (InvalidSignature, ValueError, TypeError, AttributeError):
        return False, "lease signature invalid or malformed"
    if payload.get("device_id") != device_id:
        return False, "lease bound to a different device"
    now = int(time.time()) if now is None else now
    expires = min(payload.get("lease_expires_at", 0), payload.get("license_expires_at", 0))
    if payload.get("status") != "active" or expires <= now:
        return False, "lease not active or already expired"
    return True, f"kid={payload['kid']}, valid for {(expires - now) // 3600}h"


class Report:
    def __init__(self):
        self.rows = []

    def add(self, step, ok, detail=""):
        self.rows.append((step, ok, detail))

    @property
    def ok(self):
        return bool(self.rows) and all(r[1] for r in self.rows)

    def render(self):
        lines = [f"{'RESULT':<7}{'STEP':<26}DETAIL"]
        lines += [f"{'PASS' if ok else 'FAIL':<7}{step:<26}{detail}" for step, ok, detail in self.rows]
        lines.append("OVERALL: " + ("PASS" if self.ok else "FAIL"))
        return "\n".join(lines)


def _step(report, name, fn):
    """Run fn() -> detail. Records PASS/FAIL; returns (ok, value)."""
    try:
        value = fn()
    except Unavailable as e:
        report.add(name, False, f"{SERVICE_UNAVAILABLE}: {e}")
    except ApiError as e:
        report.add(name, False, f"api_error: {e.code} (http {e.status})")
    except Exception as e:  # unexpected shape from a server we do not control
        report.add(name, False, f"unexpected: {type(e).__name__}")
    else:
        detail, result = value if isinstance(value, tuple) else (value, None)
        ok = detail is not False
        report.add(name, ok, "" if detail in (True, False) else str(detail))
        return ok, result
    return False, None


def run(base_url, license_key, timeout=10.0, out=None) -> int:
    out = out or sys.stdout
    http, dev, report = Http(base_url, timeout), Device(), Report()
    print(f"Smoke test against {http.base} with key {mask_key(license_key)}", file=out)
    state = {"keys": {}, "activation_id": None}
    request_id = uuid.uuid4().hex

    def health():
        data = http.request("GET", "/health")
        return "ok" if data.get("status") == "ok" else False

    def keys():
        data = http.request("GET", "/v1/keys")
        state["keys"] = {k["kid"]: k["public_key"] for k in data["keys"]}
        return f"{len(state['keys'])} published key(s)" if state["keys"] else False

    def activate_payload():
        return {"license_key": license_key, "device_pub": dev.pub, "device_label": "SMOKE-TEST",
                "app_version": "smoke", "request_id": request_id}

    def activate():
        data = dev.signed(http, "POST", "/v1/activate", activate_payload())
        state["activation_id"], state["lease"] = data["activation_id"], data["lease"]
        return f"activation_id={data['activation_id'][:8]}..."

    def idempotent():
        data = dev.signed(http, "POST", "/v1/activate", activate_payload())
        same = data["activation_id"] == state["activation_id"]
        return "same activation_id" if same else False

    def renew():
        data = dev.signed(http, "POST", "/v1/renew", {"activation_id": state["activation_id"]})
        ok, detail = check_lease(data["lease"], state["keys"], dev.device_id)
        return detail if ok else False

    def status():
        data = dev.signed(http, "GET", "/v1/status", query="?activation_id=" + state["activation_id"])
        return f"{data['activation']['status']}, active_devices={data['active_devices']}" \
            if data["activation"]["status"] == "active" else False

    def deactivate():
        data = dev.signed(http, "POST", "/v1/deactivate", {"activation_id": state["activation_id"]})
        return "seat freed" if data["status"] == "deactivated" else False

    try:
        _step(report, "GET /health", health)
        _step(report, "GET /v1/keys", keys)
        activated, _ = _step(report, "POST /v1/activate", activate)
        if activated:
            _step(report, "verify lease", lambda: _lease_detail(state, dev))
            _step(report, "activate idempotent", idempotent)
            _step(report, "POST /v1/renew", renew)
            _step(report, "GET /v1/status", status)
    finally:
        if state["activation_id"]:
            _step(report, "POST /v1/deactivate", deactivate)
    print(report.render(), file=out)
    return 0 if report.ok else 1


def _lease_detail(state, dev):
    ok, detail = check_lease(state["lease"], state["keys"], dev.device_id)
    return detail if ok else False


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Smoke test a remote SublimRebirth license server")
    p.add_argument("--base-url", required=True)
    p.add_argument("--license-key", default=None, help="or set SMOKE_LICENSE_KEY")
    p.add_argument("--timeout", type=float, default=10.0)
    a = p.parse_args(argv)
    key = a.license_key or os.environ.get("SMOKE_LICENSE_KEY")
    if not key:
        print("error: provide --license-key or SMOKE_LICENSE_KEY", file=sys.stderr)
        return 2
    return run(a.base_url, key, a.timeout)


if __name__ == "__main__":
    sys.exit(main())
