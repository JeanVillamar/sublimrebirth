"""State-changing pages. Every mutation: POST + CSRF, domain function from app.licenses, audit actor = admin-web:<login>.

Request bodies are never logged. The full license key exists only in the response to the issuing POST.
"""
from __future__ import annotations

import calendar
import re
import secrets
import time

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from .. import licenses
from ..licenses import anonymous_email
from ..licenses import AdminError
from . import queries, web

_EMAIL = re.compile(r"^[^@\s]{1,120}@[^@\s]+\.[^@\s]{2,}$")
_AMOUNT = re.compile(r"^\d{1,9}([.,]\d{1,2})?$")
_CURRENCY = re.compile(r"^[A-Za-z]{3,5}$")
_DATE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
MAX_PENDING_TOKENS = 200

UNEXPECTED = "No se pudo completar la acción. Revisa los datos e inténtalo de nuevo."


def _f(request: Request, name: str, limit: int = 200) -> str:
    return request.state.form.get(name, "").strip()[:limit]


def _redirect(url: str):
    return RedirectResponse(url, status_code=303)


def _end_of_day(text: str):
    m = _DATE.match(text)
    if not m:
        return None
    try:
        return calendar.timegm((int(m[1]), int(m[2]), int(m[3]), 23, 59, 59))
    except (ValueError, OverflowError):
        return None


def _new_token(app, bound_to=True) -> str:
    pending = app.state.pending_issue_tokens
    token = secrets.token_urlsafe(18)
    pending[token] = bound_to
    while len(pending) > MAX_PENDING_TOKENS:
        pending.pop(next(iter(pending)))
    return token


def register(app: FastAPI) -> None:
    # ---- customers ----------------------------------------------------------------------------------------
    @app.get("/customers/new", response_class=HTMLResponse)
    def customer_form(request: Request, _l: str = Depends(web.require_session)):
        return web.render(request, "customer_form.html", values={}, errors={})

    @app.post("/customers/new")
    def customer_add(request: Request, login: str = Depends(web.require_csrf), conn=Depends(web.get_conn)):
        values = {"name": _f(request, "name", 120), "email": _f(request, "email", 200)}
        errors = {}
        if not values["name"]:
            errors["name"] = "Escribe el nombre del cliente."
        if not _EMAIL.match(values["email"]):
            errors["email"] = "Escribe un correo válido, por ejemplo nombre@correo.com."
        if errors:
            return web.render(request, "customer_form.html", 422, values=values, errors=errors)
        cid = licenses.add_customer(conn, values["name"], values["email"], request.app.state.clock(), web.actor(login))
        return _redirect(f"/customers/{cid}?msg=customer_added")

    # ---- anonymize customer (privacy deletion request) ------------------------------------------------
    def _customer_or_404(conn, customer_id):
        c = queries.customer(conn, customer_id)
        if c is None:
            raise HTTPException(404)
        return c

    @app.get("/customers/{customer_id:int}/anonymize", response_class=HTMLResponse)
    def anonymize_form(customer_id: int, request: Request, _l: str = Depends(web.require_session),
                       conn=Depends(web.get_conn)):
        c = _customer_or_404(conn, customer_id)
        if c["email"] == anonymous_email(customer_id):
            return _redirect(f"/customers/{customer_id}?msg=already_anonymized")
        return web.render(request, "confirm_anonymize.html", c=c, errors={})

    @app.post("/customers/{customer_id:int}/anonymize")
    def anonymize_submit(customer_id: int, request: Request, login: str = Depends(web.require_csrf),
                         conn=Depends(web.get_conn)):
        c = _customer_or_404(conn, customer_id)
        if c["email"] == anonymous_email(customer_id):
            return _redirect(f"/customers/{customer_id}?msg=already_anonymized")
        if request.state.form.get("understand") != "on":
            return web.render(request, "confirm_anonymize.html", 422, c=c,
                              errors={"understand": "Marca la casilla para confirmar que entiendes que es definitivo."})
        try:
            result = licenses.anonymize_customer(conn, customer_id, request.app.state.clock(), web.actor(login))
        except AdminError:
            return _redirect(f"/customers/{customer_id}?msg=invalid_state")
        flash = "anonymized" if result["status"] == "anonymized" else "already_anonymized"
        return _redirect(f"/customers/{customer_id}?msg={flash}")

    # ---- issue license ------------------------------------------------------------------------------------
    def _issue_ctx(conn, request, values, errors, token):
        return dict(values=values, errors=errors, token=token, customers=queries.customers(conn),
                    plans=queries.plans(conn))

    @app.get("/licenses/new", response_class=HTMLResponse)
    def issue_form(request: Request, customer: str = "", _l: str = Depends(web.require_session),
                   conn=Depends(web.get_conn)):
        values = {"customer_id": customer if customer.isdigit() else "", "plan": "individual", "period": "monthly",
                  "expires": ""}
        return web.render(request, "license_form.html",
                          **_issue_ctx(conn, request, values, {}, _new_token(request.app)))

    @app.post("/licenses/new")
    def issue(request: Request, login: str = Depends(web.require_csrf), conn=Depends(web.get_conn)):
        a = request.app
        token = _f(request, "token", 80)
        if token not in a.state.pending_issue_tokens:  # already used (refresh / double click) or forged
            return _redirect("/licenses?msg=duplicate_issue")
        now = a.state.clock()
        values = {"customer_id": _f(request, "customer_id", 12), "plan": _f(request, "plan", 40),
                  "period": _f(request, "period", 20), "expires": _f(request, "expires", 12)}
        errors = {}
        cust = queries.customer(conn, int(values["customer_id"])) if values["customer_id"].isdigit() else None
        if cust is None:
            errors["customer_id"] = "Elige un cliente de la lista."
        if conn.execute("SELECT 1 FROM plans WHERE code=?", (values["plan"],)).fetchone() is None:
            errors["plan"] = "Elige un plan de la lista."
        if values["period"] not in licenses.PERIOD_SECONDS:
            errors["period"] = "Elige mensual o anual."
        expires = None
        if "period" not in errors:
            if values["expires"]:
                expires = _end_of_day(values["expires"])
                if expires is None or expires <= now:
                    errors["expires"] = "Escribe una fecha futura válida (año-mes-día)."
            elif values["plan"] == licenses.FREE_PLAN_CODE:
                expires = now + licenses.FREE_LICENSE_SECONDS
            else:
                expires = now + licenses.PERIOD_SECONDS[values["period"]]
        if errors:
            return web.render(request, "license_form.html", 422, **_issue_ctx(conn, request, values, errors, token))
        try:
            result = licenses.issue_license(conn, a.state.settings, cust["id"], values["plan"], values["period"],
                                            expires, now, web.actor(login))
        except AdminError:
            return web.render(request, "license_form.html", 422,
                              **_issue_ctx(conn, request, values, {"form": UNEXPECTED}, token))
        a.state.pending_issue_tokens.pop(token, None)
        # Rendered straight from this POST response: no redirect, no session/DB/log copy of the key.
        return web.render(request, "license_issued.html", customer=cust, public_id=result["public_id"],
                          key=result["key"], expires=expires, plan=values["plan"], regenerated=False)

    # ---- payments -----------------------------------------------------------------------------------------
    def _lic_or_404(conn, public_id):
        lic = queries.license_detail(conn, public_id)
        if lic is None:
            raise HTTPException(404)
        return lic

    @app.get("/licenses/{public_id}/payment", response_class=HTMLResponse)
    def payment_form(public_id: str, request: Request, _l: str = Depends(web.require_session),
                     conn=Depends(web.get_conn)):
        lic = _lic_or_404(conn, public_id)
        if lic["status"] == "revoked":
            return _redirect(f"/licenses/{public_id}?msg=invalid_state")
        return web.render(request, "payment_form.html", lic=lic,
                          values={"amount": "", "currency": "USD", "reference": "", "period": lic["period"]}, errors={})

    @app.post("/licenses/{public_id}/payment")
    def payment_register(public_id: str, request: Request, login: str = Depends(web.require_csrf),
                         conn=Depends(web.get_conn)):
        lic = _lic_or_404(conn, public_id)
        if lic["status"] == "revoked":
            return _redirect(f"/licenses/{public_id}?msg=invalid_state")
        values = {"amount": _f(request, "amount", 20), "currency": _f(request, "currency", 8),
                  "reference": _f(request, "reference", 120), "period": _f(request, "period", 20)}
        errors = {}
        if not _AMOUNT.match(values["amount"]):
            errors["amount"] = "Escribe el monto con números, por ejemplo 30 o 30.50."
        if not _CURRENCY.match(values["currency"]):
            errors["currency"] = "Escribe la moneda, por ejemplo USD."
        if values["period"] not in licenses.PERIOD_SECONDS:
            errors["period"] = "Elige mensual o anual."
        if errors:
            return web.render(request, "payment_form.html", 422, lic=lic, values=values, errors=errors)
        try:
            licenses.register_payment(conn, public_id, values["amount"].replace(",", "."), values["currency"].upper(),
                                      values["reference"] or None, values["period"], login,
                                      request.app.state.clock(), web.actor(login))
        except AdminError:
            return web.render(request, "payment_form.html", 422, lic=lic, values=values, errors={"form": UNEXPECTED})
        return _redirect(f"/licenses/{public_id}?msg=payment_ok")

    # ---- regenerate key (registered before the generic /licenses/{id}/{action} routes) ------------------
    @app.get("/licenses/{public_id}/regenerate-key", response_class=HTMLResponse)
    def regen_form(public_id: str, request: Request, _l: str = Depends(web.require_session),
                   conn=Depends(web.get_conn)):
        lic = _lic_or_404(conn, public_id)
        if lic["status"] == "revoked":
            return _redirect(f"/licenses/{public_id}?msg=invalid_state")
        return web.render(request, "confirm_regenerate.html", lic=lic, errors={},
                          token=_new_token(request.app, public_id))

    @app.post("/licenses/{public_id}/regenerate-key")
    def regen_submit(public_id: str, request: Request, login: str = Depends(web.require_csrf),
                     conn=Depends(web.get_conn)):
        a = request.app
        lic = _lic_or_404(conn, public_id)
        if lic["status"] == "revoked":
            return _redirect(f"/licenses/{public_id}?msg=invalid_state")
        token = _f(request, "token", 80)
        if a.state.pending_issue_tokens.get(token) != public_id:  # already used (refresh), forged or for another license
            return _redirect(f"/licenses/{public_id}?msg=duplicate_regenerate")
        if request.state.form.get("understand") != "on":
            return web.render(request, "confirm_regenerate.html", 422, lic=lic, token=token,
                              errors={"understand": "Marca la casilla para confirmar que entiendes lo que va a pasar."})
        try:
            result = licenses.regenerate_key(conn, a.state.settings, public_id, a.state.clock(), web.actor(login))
        except AdminError:
            return _redirect(f"/licenses/{public_id}?msg=invalid_state")
        a.state.pending_issue_tokens.pop(token, None)
        lic = _lic_or_404(conn, public_id)
        return web.render(request, "license_issued.html", customer={"name": lic["customer_name"]},
                          public_id=public_id, key=result["key"], expires=lic["expires_at"], plan=lic["plan_code"],
                          regenerated=True)

    # ---- suspend / reactivate / revoke --------------------------------------------------------------------
    TRANSITIONS = {  # url word -> (required current status, new status, flash key)
        "suspend": ("active", "suspended", "suspended"),
        "reactivate": ("suspended", "active", "reactivated"),
        "revoke": (None, "revoked", "revoked"),
    }

    def _transition(public_id, action, conn):
        if action not in TRANSITIONS:
            raise HTTPException(404)
        lic = _lic_or_404(conn, public_id)
        required, new, flash = TRANSITIONS[action]
        valid = lic["status"] != "revoked" and (required is None or lic["status"] == required)
        return lic, new, flash, valid

    @app.get("/licenses/{public_id}/{action}", response_class=HTMLResponse)
    def confirm_form(public_id: str, action: str, request: Request, _l: str = Depends(web.require_session),
                     conn=Depends(web.get_conn)):
        lic, _new, _flash, valid = _transition(public_id, action, conn)
        if not valid:
            return _redirect(f"/licenses/{public_id}?msg=invalid_state")
        return web.render(request, "confirm_status.html", lic=lic, action=action, errors={})

    @app.post("/licenses/{public_id}/{action}")
    def confirm_submit(public_id: str, action: str, request: Request, login: str = Depends(web.require_csrf),
                       conn=Depends(web.get_conn)):
        lic, new, flash, valid = _transition(public_id, action, conn)
        if not valid:
            return _redirect(f"/licenses/{public_id}?msg=invalid_state")
        if action == "revoke" and request.state.form.get("understand") != "on":
            return web.render(request, "confirm_status.html", 422, lic=lic, action=action,
                              errors={"understand": "Marca la casilla para confirmar que entiendes que es definitivo."})
        try:
            licenses.set_status(conn, public_id, new, request.app.state.clock(), web.actor(login))
        except AdminError:
            return _redirect(f"/licenses/{public_id}?msg=invalid_state")
        return _redirect(f"/licenses/{public_id}?msg={flash}")

    # ---- release activation (PC change) -------------------------------------------------------------------
    def _activation_or_404(conn, apid):
        act = queries.activation(conn, apid)
        if act is None:
            raise HTTPException(404)
        return act

    @app.get("/activations/{apid}/release", response_class=HTMLResponse)
    def release_form(apid: str, request: Request, _l: str = Depends(web.require_session), conn=Depends(web.get_conn)):
        act = _activation_or_404(conn, apid)
        if act["status"] != "active":
            return _redirect(f"/licenses/{act['license_public_id']}?msg=invalid_state")
        return web.render(request, "release_form.html", act=act)

    @app.post("/activations/{apid}/release")
    def release(apid: str, request: Request, login: str = Depends(web.require_csrf), conn=Depends(web.get_conn)):
        act = _activation_or_404(conn, apid)
        if act["status"] != "active":
            return _redirect(f"/licenses/{act['license_public_id']}?msg=invalid_state")
        licenses.release_activation(conn, apid, request.app.state.clock(), web.actor(login))
        return _redirect(f"/licenses/{act['license_public_id']}?msg=released")
