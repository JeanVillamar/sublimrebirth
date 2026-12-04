"""Private admin web UI (ASGI app). Separate from the public API app: app.main never imports this package."""
from __future__ import annotations

import logging
import os
import sqlite3
import time

from fastapi import Depends, FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from .. import db
from ..config import Settings
from ..errors import ApiError
from ..ratelimit import RateLimiter
from . import session as sess
from . import web
from .passwords import verify_password
from .settings import AdminSettings

log = logging.getLogger("license.admin_web")

CSP = "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
SECURITY_HEADERS = {
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "Pragma": "no-cache",
}


def create_app(settings: Settings | None = None, admin: AdminSettings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    admin = admin or AdminSettings.from_env()
    app = FastAPI(title="SublimRebirth license admin", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings
    app.state.admin = admin
    app.state.clock = lambda: int(time.time())
    app.state.limiter = RateLimiter(settings)
    app.state.connect = lambda: db.connect(settings.database_path)
    app.state.env = web.make_env()
    app.state.pending_issue_tokens = {}
    boot = app.state.connect()
    try:
        db.migrate(boot)
    finally:
        boot.close()

    @app.middleware("http")
    async def _gate(request: Request, call_next):
        request.state.login = None
        if request.url.path == "/health":
            response = JSONResponse({"status": "ok"})
        else:
            login = request.headers.get("Tailscale-User-Login", "").strip()
            if not admin.trust_tailscale_headers:
                login = admin.allowed_logins[0]
            if login not in admin.allowed_logins:
                response = web.forbidden(request)
            else:
                request.state.login = login
                try:
                    response = await call_next(request)
                except Exception:
                    log.exception("unhandled error")  # never includes request bodies
                    response = web.render(request, "error.html", 500, title="Error",
                                          message="Ocurrió un error inesperado. No se perdió información.")
        for k, v in SECURITY_HEADERS.items():
            response.headers[k] = v
        payload = getattr(request.state, "session", None)
        if payload is not None and not getattr(request.state, "clear_session", False):
            response.set_cookie(sess.COOKIE_NAME, sess.sign(admin.session_secret, payload), httponly=True,
                                secure=True, samesite="strict", path="/", max_age=admin.session_idle_seconds)
        elif getattr(request.state, "clear_session", False):
            response.delete_cookie(sess.COOKIE_NAME, path="/", secure=True, httponly=True, samesite="strict")
        return response

    @app.exception_handler(web.Deny)
    async def _deny(_: Request, exc: web.Deny):
        return exc.response

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException):
        if exc.status_code == 404:
            return web.render(request, "error.html", 404, title="No encontrado",
                              message="Esa página no existe.", login=None, csrf="")
        return web.render(request, "error.html", exc.status_code, title="Error",
                          message="No se pudo completar la solicitud.", login=None, csrf="")

    app.mount("/static", StaticFiles(directory=os.path.join(web.BASE, "static")), name="static")
    register_auth(app)
    from . import actions, views
    actions.register(app)  # before views: /licenses/new must win over /licenses/{public_id}
    views.register(app)
    return app


def register_auth(app: FastAPI) -> None:
    @app.get("/login", response_class=HTMLResponse)
    def login_page(request: Request):
        token = sess.login_csrf(app.state.admin.session_secret, request.state.login, app.state.clock())
        return web.render(request, "login.html", csrf=token, login=None, error=None)

    @app.post("/login")
    async def login_submit(request: Request):
        a = request.app
        now = a.state.clock()
        form = await request.form()
        if not sess.login_csrf_ok(a.state.admin.session_secret, request.state.login, now, str(form.get("csrf_token", ""))):
            return web.forbidden(request, message="La página expiró. Vuelve a intentarlo.")
        key = "admin-login:" + request.state.login
        token = sess.login_csrf(a.state.admin.session_secret, request.state.login, now)
        try:
            a.state.limiter.check_key(key, now)
        except ApiError:
            return web.render(request, "login.html", 429, csrf=token, login=None,
                              error="Demasiados intentos. Espera unos minutos e inténtalo de nuevo.")
        password = form.get("password")
        ok = isinstance(password, str) and bool(a.state.admin.password_hash) and \
            verify_password(password, a.state.admin.password_hash)
        if not ok:
            a.state.limiter.record_failure(key, now)
            return web.render(request, "login.html", 401, csrf=token, login=None, error="Contraseña incorrecta.")
        a.state.limiter.record_success(key)
        request.state.session = sess.new_payload(request.state.login, now)
        return RedirectResponse("/", status_code=303)

    @app.post("/logout")
    def logout(request: Request, _login: str = Depends(web.require_csrf)):
        request.state.clear_session = True
        return RedirectResponse("/login", status_code=303)


def __getattr__(name):  # lazy `app` so a bad prod config fails loudly when uvicorn loads it, not on import of tests
    if name == "app":
        globals()["app"] = create_app()
        return globals()["app"]
    raise AttributeError(name)
