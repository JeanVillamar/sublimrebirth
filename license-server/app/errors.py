"""Stable error codes and the JSON error envelope."""
from __future__ import annotations

HTTP_STATUS = {
    "invalid_license": 404,
    "license_expired": 403,
    "license_suspended": 403,
    "license_revoked": 403,
    "device_limit_reached": 409,
    "activation_not_found": 404,
    "invalid_signature": 401,
    "stale_timestamp": 401,
    "replayed_nonce": 401,
    "clock_rollback_detected": 409,
    "rate_limited": 429,
    "daily_limit_reached": 429,
    "refund_window_expired": 409,
    "request_refunded": 409,
    "usage_not_found": 404,
    "already_registered": 409,
    "already_claimed": 410,
    "claim_expired": 410,
    "download_invalid": 404,
    "download_expired": 410,
    "downloads_unavailable": 503,
    "bad_request": 422,
    "not_found": 404,
    "server_error": 500,
}


class ApiError(Exception):
    def __init__(self, code, message=None, extra=None, headers=None):
        super().__init__(message or code)
        self.code = code
        self.message = message or code.replace("_", " ")
        self.status = HTTP_STATUS[code]
        self.extra = extra or {}
        self.headers = headers or {}

    def body(self):
        err = {"code": self.code, "message": self.message}
        err.update(self.extra)
        return {"error": err}
