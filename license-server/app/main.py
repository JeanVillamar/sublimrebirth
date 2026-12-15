from __future__ import annotations

import logging
import os
import sqlite3

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

import time

from . import db, routes, routes_public
from .config import Settings
from .ratelimit import RateLimiter
from .errors import ApiError
from .cors import cors_policy

log = logging.getLogger("license")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    logging.basicConfig(level=settings.log_level)
    app = FastAPI(title="SublimRebirth license server", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings
    app.state.clock = lambda: int(time.time())
    app.state.limiter = RateLimiter(settings)
    app.state.connect = lambda: db.connect(settings.database_path)
    boot = app.state.connect()
    try:
        db.migrate(boot)
    finally:
        boot.close()
    routes.register(app)
    routes_public.register(app)

    @app.middleware("http")
    async def _cors(request: Request, call_next):
        return await cors_policy(settings, request, call_next)

    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError):
        return JSONResponse(exc.body(), status_code=exc.status, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        return JSONResponse(ApiError("bad_request", "invalid request body").body(), status_code=422)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException):
        code = "not_found" if exc.status_code in (404, 405) else "bad_request"
        return JSONResponse(ApiError(code).body(), status_code=exc.status_code if exc.status_code in (404, 405) else 422)

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception):
        log.exception("unhandled error")
        return JSONResponse(ApiError("server_error", "internal error").body(), status_code=500)

    @app.get("/health")
    def health():
        try:
            os.makedirs(os.path.dirname(settings.database_path) or ".", exist_ok=True)
            conn = sqlite3.connect(settings.database_path, timeout=5)
            try:
                conn.execute("SELECT 1").fetchone()
            finally:
                conn.close()
        except Exception:
            return JSONResponse({"status": "degraded", "db": "error"}, status_code=503)
        return {"status": "ok", "db": "ok"}

    return app


def _default_app():
    try:
        return create_app()
    except Exception:  # module import must not crash tooling without env
        return None


app = _default_app()
