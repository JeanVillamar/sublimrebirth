"""Read-only pages."""
from __future__ import annotations

from fastapi import Depends, FastAPI, Request
from fastapi.responses import HTMLResponse

from . import web


def register(app: FastAPI) -> None:
    @app.get("/", response_class=HTMLResponse)
    def dashboard(request: Request, _login: str = Depends(web.require_session)):
        return web.render(request, "dashboard.html")
