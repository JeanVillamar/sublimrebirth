"""Public endpoints for the website and the payment gateway (no device proof): downloads, free signup, claim, webhooks."""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

from . import downloads
from .routes import client_ip


def register(app: FastAPI) -> None:
    st = app.state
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
