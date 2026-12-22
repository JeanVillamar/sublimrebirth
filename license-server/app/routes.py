from __future__ import annotations

import json

from fastapi import FastAPI, Request
from pydantic import BaseModel, Field, ValidationError, field_validator
from starlette.concurrency import run_in_threadpool

from . import service, security, signing
from .errors import ApiError


class ActivateBody(BaseModel):
    license_key: str = Field(min_length=1, max_length=64)
    device_pub: str = Field(min_length=40, max_length=64)
    device_label: str | None = Field(default=None, max_length=64)
    app_version: str | None = Field(default=None, max_length=32)
    request_id: str = Field(min_length=8, max_length=64)

    @field_validator("device_pub")
    @classmethod
    def _pub(cls, v):
        if not security.valid_public_key(v):
            raise ValueError("invalid public key")
        return v


class ActivationRef(BaseModel):
    activation_id: str = Field(min_length=4, max_length=64)


class UsageBody(ActivationRef):
    request_id: str = Field(pattern=r"^[A-Za-z0-9_-]{16,64}$")


class RefundBody(UsageBody):
    cancel_pending: bool = False


class ConsumeBody(UsageBody):
    action: str

    @field_validator("action")
    @classmethod
    def _action(cls, v):
        if v not in service.USAGE_ACTIONS:
            raise ValueError("unknown action")
        return v


def parse(model, body: bytes):
    try:
        return model.model_validate_json(body)
    except ValidationError:
        raise ApiError("bad_request", "invalid request body") from None


def client_ip(request: Request, settings) -> str:
    if settings.trust_proxy:
        xff = request.headers.get("x-forwarded-for")
        if xff:
            return xff.split(",")[-1].strip()  # rightmost entry = added by our trusted proxy
    return request.client.host if request.client else "unknown"


def register(app: FastAPI) -> None:
    st = app.state

    def with_conn(fn):
        conn = st.connect()
        try:
            return fn(conn)
        finally:
            conn.close()

    @app.get("/v1/keys")
    def keys():
        return {"keys": with_conn(signing.list_public_keys)}

    @app.post("/v1/activate")
    async def activate(request: Request):
        raw = await request.body()

        def run():
            now = st.clock()
            ip = client_ip(request, st.settings)
            st.limiter.check_ip(ip, now)
            req = parse(ActivateBody, raw)

            def go(conn):
                dev = service.verify_proof(conn, st.settings, now, "POST", request.url.path, raw,
                                           request.headers, pub_b64u=req.device_pub)
                return service.activate(conn, st.settings, st.limiter, now, ip, req, dev)
            return with_conn(go)
        return await run_in_threadpool(run)

    def proofed(request, raw, action):
        """Shared pipeline for device-authorized endpoints: proof first, then the action."""
        now = st.clock()

        def go(conn):
            dev = service.verify_proof(conn, st.settings, now, request.method, request.url.path, raw,
                                       request.headers)
            return action(conn, now, int(request.headers["x-timestamp"]), dev)
        return with_conn(go)

    @app.post("/v1/renew")
    async def renew(request: Request):
        raw = await request.body()

        def run():
            ref = parse(ActivationRef, raw)
            return proofed(request, raw, lambda conn, now, ts, dev: service.renew(
                conn, st.settings, now, ts, dev, ref.activation_id))
        return await run_in_threadpool(run)

    @app.post("/v1/deactivate")
    async def deactivate(request: Request):
        raw = await request.body()

        def run():
            ref = parse(ActivationRef, raw)
            return proofed(request, raw, lambda conn, now, ts, dev: service.deactivate(
                conn, now, dev, ref.activation_id))
        return await run_in_threadpool(run)

    @app.post("/v1/usage/consume")
    async def usage_consume(request: Request):
        raw = await request.body()

        def run():
            req = parse(ConsumeBody, raw)
            def reserve(conn, now, ts, device_id):
                permit = None
                if req.action == "generate_dtf":
                    permit = service.signer_for(conn, st.settings).sign({
                        "v": 1, "purpose": "generate_dtf", "request_id": req.request_id,
                        "iat": now, "exp": now + 90,
                    })
                result = service.consume_usage(conn, now, device_id, req.activation_id,
                                               req.request_id, req.action)
                if permit is not None:
                    result["permit"] = permit
                return result

            return proofed(request, raw, reserve)
        return await run_in_threadpool(run)

    @app.post("/v1/usage/refund")
    async def usage_refund(request: Request):
        raw = await request.body()

        def run():
            req = parse(RefundBody, raw)
            return proofed(request, raw, lambda conn, now, ts, dev: service.refund_usage(
                conn, now, dev, req.activation_id, req.request_id, cancel_pending=req.cancel_pending))
        return await run_in_threadpool(run)

    @app.get("/v1/status")
    async def status(request: Request, activation_id: str = ""):
        raw = await request.body()

        def run():
            ref = parse(ActivationRef, json.dumps({"activation_id": activation_id}).encode())
            return proofed(request, raw, lambda conn, now, ts, dev: service.status(
                conn, now, dev, ref.activation_id))
        return await run_in_threadpool(run)
