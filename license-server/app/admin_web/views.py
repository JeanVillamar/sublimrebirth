"""Read-only pages."""
from __future__ import annotations

from urllib.parse import urlencode

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse

from ..licenses import anonymous_email
from . import queries, web


def register(app: FastAPI) -> None:
    @app.get("/", response_class=HTMLResponse)
    def dashboard(request: Request, _login: str = Depends(web.require_session), conn=Depends(web.get_conn)):
        now = request.app.state.clock()
        return web.render(request, "dashboard.html", counts=queries.counts(conn, now),
                          expiring=queries.expiring_soon(conn, now), recent=queries.recent_audit(conn, 10))

    @app.get("/customers", response_class=HTMLResponse)
    def customers(request: Request, _login: str = Depends(web.require_session), conn=Depends(web.get_conn)):
        return web.render(request, "customers.html", rows=queries.customers(conn))

    @app.get("/customers/{customer_id:int}", response_class=HTMLResponse)
    def customer_detail(customer_id: int, request: Request, _login: str = Depends(web.require_session),
                        conn=Depends(web.get_conn)):
        c = queries.customer(conn, customer_id)
        if c is None:
            raise HTTPException(404)
        return web.render(request, "customer_detail.html", c=c, rows=queries.customer_licenses(conn, customer_id),
                          msg=web.flash(request), anonymized=c["email"] == anonymous_email(customer_id))

    @app.get("/licenses", response_class=HTMLResponse)
    def licenses(request: Request, status: str = "", q: str = "", page: str = "1",
                 _login: str = Depends(web.require_session), conn=Depends(web.get_conn)):
        now = request.app.state.clock()
        page_n = queries.page_number(page)
        status = status if status in queries.STATUS_FILTERS else ""
        rows, total = queries.licenses_page(conn, now, status, q, page_n)
        return web.render(request, "licenses.html", rows=rows, total=total, filter_status=status, q=q.strip()[:80],
                          pager_query=urlencode({"q": q.strip()[:80], "status": status}) + "&", page=page_n, pages=queries.total_pages(total, queries.PAGE_SIZE), msg=web.flash(request))

    @app.get("/licenses/{public_id}", response_class=HTMLResponse)
    def license_detail(public_id: str, request: Request, _login: str = Depends(web.require_session),
                       conn=Depends(web.get_conn)):
        lic = queries.license_detail(conn, public_id)
        if lic is None:
            raise HTTPException(404)
        return web.render(request, "license_detail.html", lic=lic,
                          activations=queries.license_activations(conn, lic["id"]),
                          payments=queries.license_payments(conn, lic["id"]), msg=web.flash(request))

    @app.get("/audit", response_class=HTMLResponse)
    def audit(request: Request, page: str = "1", _login: str = Depends(web.require_session),
              conn=Depends(web.get_conn)):
        page_n = queries.page_number(page)
        rows, total = queries.audit_page(conn, page_n)
        return web.render(request, "audit.html", rows=rows, total=total, page=page_n,
                          pages=queries.total_pages(total, queries.AUDIT_PAGE_SIZE))

    @app.get("/plans", response_class=HTMLResponse)
    def plans(request: Request, _login: str = Depends(web.require_session), conn=Depends(web.get_conn)):
        return web.render(request, "plans.html", rows=queries.plans(conn))
