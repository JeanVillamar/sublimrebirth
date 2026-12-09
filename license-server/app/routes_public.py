"""Public endpoints for the website and the payment gateway (no device proof): downloads, free signup, claim, webhooks."""
from __future__ import annotations

import json
import re

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

from pydantic import BaseModel, Field

from . import claims, downloads, polar, signup
from .errors import ApiError
from .routes import client_ip, parse
from fastapi.responses import JSONResponse


class SignupBody(BaseModel):
    email: str = Field(max_length=320)
    website: str | None = Field(default=None, max_length=500)  # honeypot


def register(app: FastAPI) -> None:
    st = app.state

    def with_conn(fn):
        conn = st.connect()
        try:
            return fn(conn)
        finally:
            conn.close()
    downloads.verify_at_startup(st.settings)

    @app.get("/v1/downloads/{token}")
    async def download(token: str, request: Request):
        def run():
            now = st.clock()
            st.limiter.check_ip(client_ip(request, st.settings), now)
            payload = downloads.parse_token(st.settings, token, now)
            return downloads.resolve_file(st.settings, payload["f"])
        path, name = await run_in_threadpool(run)
        return FileResponse(path, media_type="application/octet-stream", filename=name,
                            headers={"Cache-Control": "private, no-store"})

    @app.post("/v1/free/signup")
    async def free_signup(request: Request):
        raw = await request.body()

        def run():
            now = st.clock()
            ip = client_ip(request, st.settings)
            st.limiter.check_ip(ip, now)
            req = parse(SignupBody, raw)
            return with_conn(lambda conn: signup.free_signup(conn, st.settings, st.limiter, now, ip, req.email,
                                                             req.website))
        return await run_in_threadpool(run)

    @app.get("/v1/checkout/claim")
    async def checkout_claim(request: Request, checkout_id: str = ""):
        def run():
            now = st.clock()
            st.limiter.check_ip(client_ip(request, st.settings), now)
            if not re.fullmatch(r"[A-Za-z0-9_\-]{1,200}", checkout_id):
                raise ApiError("bad_request", "checkout_id no válido")
            return with_conn(lambda conn: claims.claim(conn, st.settings, now, checkout_id))
        status, body = await run_in_threadpool(run)
        return JSONResponse(body, status_code=status, headers={"Cache-Control": "no-store"})

    @app.post("/v1/webhooks/polar")
    async def polar_webhook(request: Request):
        raw = await request.body()

        def run():
            if not st.settings.polar_enabled:
                raise ApiError("not_found")
            now = st.clock()
            wid = polar.verify_signature(st.settings, request.headers, raw, now)
            try:
                event = json.loads(raw)
            except ValueError:
                raise ApiError("bad_request", "invalid webhook payload") from None
            return with_conn(lambda conn: polar.process(conn, st.settings, now, wid, event))
        return await run_in_threadpool(run)
