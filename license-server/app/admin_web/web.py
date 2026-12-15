"""Shared plumbing: template rendering, request guards (session, CSRF) and the Deny exception."""
from __future__ import annotations

import hmac
import os

import jinja2
from fastapi import Request
from fastapi.responses import HTMLResponse, RedirectResponse

from . import session as sess

BASE = os.path.dirname(os.path.abspath(__file__))
ACTOR_PREFIX = "admin-web:"


class Deny(Exception):
    """Raised by guards; carries the response to send."""

    def __init__(self, response):
        self.response = response


def make_env() -> jinja2.Environment:
    env = jinja2.Environment(loader=jinja2.FileSystemLoader(os.path.join(BASE, "templates")),
                             autoescape=jinja2.select_autoescape(["html"], default_for_string=True, default=True),
                             undefined=jinja2.StrictUndefined)
    from . import formatting
    formatting.install(env)
    return env


def render(request: Request, template: str, status: int = 200, **ctx) -> HTMLResponse:
    st = request.state
    ctx.setdefault("csrf", getattr(st, "csrf", ""))
    ctx.setdefault("login", getattr(st, "session_login", None))
    ctx.setdefault("now", request.app.state.clock())
    body = request.app.state.env.get_template(template).render(**ctx)
    return HTMLResponse(body, status_code=status)


def forbidden(request: Request, status: int = 403, message: str = "No tienes permiso para ver esta página."):
    return render(request, "error.html", status, title="Acceso denegado", message=message)


def actor(login: str) -> str:
    return ACTOR_PREFIX + login


def current_login(request: Request) -> str:
    return request.state.login


def require_session(request: Request) -> str:
    """Dependency: valid signed session for the identity in the Tailscale header, else redirect to /login."""
    app = request.app
    now = app.state.clock()
    payload = sess.verify(app.state.admin.session_secret, request.cookies.get(sess.COOKIE_NAME),
                          request.state.login, now, app.state.admin.session_idle_seconds)
    if payload is None:
        raise Deny(RedirectResponse("/login", status_code=303))
    payload["s"] = now  # sliding idle window; the cookie is re-issued by the middleware
    request.state.session = payload
    request.state.session_login = payload["l"]
    request.state.csrf = sess.csrf_for(app.state.admin.session_secret, payload)
    return payload["l"]


async def require_csrf(request: Request) -> str:
    """Dependency for POST routes: session + CSRF. Leaves the parsed form in request.state.form."""
    login = require_session(request)
    form = await request.form()
    token = form.get("csrf_token")
    if not isinstance(token, str) or not hmac.compare_digest(token, request.state.csrf):
        raise Deny(forbidden(request, message="La página expiró o no es válida. Vuelve a intentarlo."))
    request.state.form = {k: v for k, v in form.items() if isinstance(v, str)}
    return login


def get_conn(request: Request):
    conn = request.app.state.connect()
    try:
        yield conn
    finally:
        conn.close()


# Whitelisted flash messages: the query string carries only a key, never text, so nothing can be injected.
FLASH = {
    "customer_added": ("ok", "Cliente agregado correctamente."),
    "payment_ok": ("ok", "Pago registrado. La licencia se extendió."),
    "suspended": ("ok", "Licencia suspendida. Se aplicará cuando el programa renueve su permiso."),
    "reactivated": ("ok", "Licencia reactivada."),
    "revoked": ("ok", "Licencia revocada de forma definitiva."),
    "released": ("ok", "Computadora liberada. El cliente ya puede activar la licencia en otra."),
    "anonymized": ("ok", "Cliente anonimizado. Sus datos personales se borraron y sus licencias quedaron revocadas."),
    "already_anonymized": ("warn", "Ese cliente ya estaba anonimizado."),
    "invalid_state": ("warn", "Esa acción ya no se puede hacer con la licencia en su estado actual."),
    "duplicate_regenerate": ("warn", "Esa clave ya se cambió. Por seguridad la clave nueva no se puede volver a mostrar."),
    "duplicate_issue": ("warn", "Esa licencia ya se emitió. Por seguridad la clave no se puede volver a mostrar."),
}


def flash(request: Request):
    key = request.query_params.get("msg", "")
    item = FLASH.get(key)
    return {"kind": item[0], "text": item[1]} if item else None
