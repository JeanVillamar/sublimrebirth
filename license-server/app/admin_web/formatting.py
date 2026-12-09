"""Jinja filters: dates in UTC, Spanish status labels, short ids."""
from __future__ import annotations

import json

import time

STATUS_ES = {"active": "Activa", "suspended": "Suspendida", "revoked": "Revocada", "expired": "Vencida",
             "deactivated": "Liberada"}
PERIOD_ES = {"monthly": "Mensual", "annual": "Anual"}


ACTION_ES = {
    "customer.add": "Cliente agregado", "license.issue": "Licencia emitida", "license.suspend": "Licencia suspendida",
    "license.resume": "Licencia reactivada", "license.revoke": "Licencia revocada", "payment.register": "Pago registrado",
    "activation.released": "Computadora liberada", "plan.set": "Plan modificado", "key.generate": "Llave de firma creada",
    "key.retire": "Llave de firma retirada",
}


def fdate(ts) -> str:
    return "-" if ts is None else time.strftime("%Y-%m-%d", time.gmtime(int(ts)))


def fdatetime(ts) -> str:
    return "-" if ts is None else time.strftime("%Y-%m-%d %H:%M", time.gmtime(int(ts))) + " UTC"


def effective_status(status: str, expires_at: int, now: int) -> str:
    return "expired" if status == "active" and expires_at <= now else status


def _features(raw):
    try:
        data = json.loads(raw or "{}")
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def install(env) -> None:
    env.filters["fromjson"] = _features
    env.filters["fdate"] = fdate
    env.filters["fdatetime"] = fdatetime
    env.filters["status_es"] = lambda s: STATUS_ES.get(s, s)
    env.filters["action_es"] = lambda a: ACTION_ES.get(a, a)
    env.filters["period_es"] = lambda s: PERIOD_ES.get(s, s)
    env.globals["effective_status"] = effective_status
