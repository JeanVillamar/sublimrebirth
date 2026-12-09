"""Narrow CORS policy for /v1/* only (no credentials, explicit origins, fixed methods/headers).

A CEP panel loaded from file:// sends `Origin: null`; its custom X-* headers force a preflight.
Whether CEP 7 actually enforces CORS for panel XHR is unverified; this policy is the safe default either way.
"""
from __future__ import annotations

from fastapi import Request, Response

ALLOW_METHODS = ("GET", "POST", "OPTIONS")
ALLOW_HEADERS = ("x-device-id", "x-timestamp", "x-nonce", "x-signature", "content-type")
EXPOSE_HEADERS = "Retry-After"
MAX_AGE = "600"


# Public browser endpoints used by the marketing site; only these answer the website origins (ALLOWED_ORIGINS).
WEB_PATHS = ("/v1/free/signup", "/v1/checkout/claim")
# Server-to-server / navigation endpoints: never CORS.
NO_CORS_PREFIXES = ("/v1/webhooks/", "/v1/downloads/")


def _origin_ok(settings, origin: str | None, path: str = "") -> bool:
    if origin is None:
        return False
    if origin in settings.cors_allow_origins:
        return True
    return path in WEB_PATHS and origin in settings.allowed_origins


async def cors_policy(settings, request: Request, call_next):
    path = request.url.path
    if not path.startswith("/v1/") or path.startswith(NO_CORS_PREFIXES):
        return await call_next(request)
    if not settings.cors_allow_origins and not (path in WEB_PATHS and settings.allowed_origins):
        return await call_next(request)
    origin = request.headers.get("origin")
    preflight = request.method == "OPTIONS" and "access-control-request-method" in request.headers
    if preflight:
        wanted = [h.strip().lower() for h in request.headers.get("access-control-request-headers", "").split(",") if h.strip()]
        method = request.headers["access-control-request-method"].upper()
        if not (_origin_ok(settings, origin, path) and method in ALLOW_METHODS and all(h in ALLOW_HEADERS for h in wanted)):
            return Response(status_code=403, headers={"Vary": "Origin"})
        return Response(status_code=204, headers={
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Methods": ", ".join(ALLOW_METHODS),
            "Access-Control-Allow-Headers": ", ".join(ALLOW_HEADERS),
            "Access-Control-Max-Age": MAX_AGE,
            "Vary": "Origin"})
    response = await call_next(request)
    if _origin_ok(settings, origin, path):
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Expose-Headers"] = EXPOSE_HEADERS
    response.headers.append("Vary", "Origin")
    return response
