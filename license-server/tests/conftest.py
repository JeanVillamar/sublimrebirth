import pytest
from fastapi.testclient import TestClient

from app import licenses, signing
from app.config import Settings
from app.main import create_app

PEPPER = "test-pepper-test-pepper-test-pepper"
T0 = 1_800_000_000


class Clock:
    def __init__(self, t=T0):
        self.t = t

    def __call__(self):
        return int(self.t)

    def advance(self, seconds):
        self.t += seconds


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def settings(tmp_path):
    keys = tmp_path / "keys"
    keys.mkdir()
    return Settings(
        database_path=str(tmp_path / "license.db"),
        signing_key_dir=str(keys),
        license_key_pepper=PEPPER,
        rate_limit_ip_per_min=1000,
    )


def build_app(settings, clock):
    app = create_app(settings)
    app.state.clock = clock
    conn = app.state.connect()
    signing.generate_key(conn, settings.signing_key_dir, now=clock())
    conn.close()
    return app


@pytest.fixture
def app(settings, clock):
    return build_app(settings, clock)


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def conn(app):
    c = app.state.connect()
    yield c
    c.close()


@pytest.fixture
def issue(conn, settings, clock):
    """issue(plan='individual', days=30) -> (license_key, license_public_id)"""
    cust = licenses.add_customer(conn, "Cliente Demo", "demo@example.com", now=clock())

    def _issue(plan="individual", days=30, period="monthly"):
        r = licenses.issue_license(conn, settings, customer_id=cust, plan_code=plan, period=period,
                                   expires_at=clock() + days * 86400, now=clock())
        return r["key"], r["public_id"]

    return _issue


# ---- admin web fixtures -------------------------------------------------------------------------------------
import re as _re

from app.admin_web import passwords as _pw
from app.admin_web.main import create_app as create_admin_app
from app.admin_web.settings import AdminSettings

ADMIN_LOGIN = "owner@example.com"
ADMIN_PASSWORD = "correct horse battery staple"


@pytest.fixture
def web_settings(tmp_path):
    return Settings(
        database_path=str(tmp_path / "license.db"),
        signing_key_dir=str(tmp_path / "keys"),
        license_key_pepper=PEPPER,
        rate_limit_fail_max=3,
        rate_limit_lockout_seconds=900,
    )


@pytest.fixture
def admin_settings():
    return AdminSettings(
        allowed_logins=(ADMIN_LOGIN,),
        password_hash=_pw.hash_password(ADMIN_PASSWORD, n=2 ** 4),
        session_secret=b"x" * 32,
        session_idle_seconds=1800,
        trust_tailscale_headers=True,
    )


@pytest.fixture
def web_app(web_settings, admin_settings, clock):
    a = create_admin_app(web_settings, admin_settings)
    a.state.clock = clock
    return a


def csrf_from(html: str) -> str:
    m = _re.search(r'name="csrf_token" value="([^"]+)"', html)
    assert m, "no csrf token in page"
    return m.group(1)


class WebClient:
    """TestClient wrapper that sends the Tailscale identity header and knows how to log in."""

    def __init__(self, app, login=ADMIN_LOGIN):
        self.c = TestClient(app, base_url="https://testserver", follow_redirects=False)
        self.login_header = login

    def request(self, method, url, headers=None, **kw):
        h = {} if self.login_header is None else {"Tailscale-User-Login": self.login_header}
        h.update(headers or {})
        return self.c.request(method, url, headers=h, **kw)

    def get(self, url, **kw):
        return self.request("GET", url, **kw)

    def post(self, url, data=None, **kw):
        return self.request("POST", url, data=data, **kw)

    def login(self, password=ADMIN_PASSWORD):
        page = self.get("/login")
        return self.post("/login", data={"password": password, "csrf_token": csrf_from(page.text)})

    def csrf(self, url="/"):
        return csrf_from(self.get(url).text)

    def post_form(self, url, data, csrf_url):
        """POST with a valid CSRF token taken from the page at csrf_url."""
        return self.post(url, data={**data, "csrf_token": self.csrf(csrf_url)})


@pytest.fixture
def web(web_app):
    return WebClient(web_app)


# ---- payments / downloads fixtures --------------------------------------------------------------------------
import base64 as _b64
import dataclasses as _dc
import hashlib as _hl
import json as _json

WEBHOOK_SECRET = "whsec_" + _b64.b64encode(b"0123456789abcdef0123456789abcdef").decode()
INSTALLER_NAME = "SublimRebirth-0.9.3-Illustrator-2023-Piloto.exe"
INSTALLER_BYTES = b"MZ-fake-installer-" * 500
PRODUCT_MAP = {
    "prod_ind_month": {"plan_code": "individual", "period": "month", "billing": "subscription"},
    "prod_ind_year_once": {"plan_code": "individual", "period": "year", "billing": "one_time"},
    "prod_shop_month": {"plan_code": "workshop", "period": "month", "billing": "subscription"},
}


@pytest.fixture
def downloads_dir(tmp_path):
    d = tmp_path / "downloads"
    d.mkdir()
    (d / INSTALLER_NAME).write_bytes(INSTALLER_BYTES)
    (d / "downloads.json").write_text(_json.dumps({"latest": {
        "version": "0.9.3", "file": INSTALLER_NAME, "sha256": _hl.sha256(INSTALLER_BYTES).hexdigest(),
        "illustrator": "2023"}}))
    return d


@pytest.fixture
def pay_settings(settings, downloads_dir):
    return _dc.replace(settings, polar_enabled=True, polar_webhook_secret=WEBHOOK_SECRET,
                       polar_product_map=PRODUCT_MAP, downloads_dir=str(downloads_dir),
                       allowed_origins=("https://sublimrebirth.com", "https://www.sublimrebirth.com"),
                       public_base_url="https://licencias.example.test")


@pytest.fixture
def pay_app(pay_settings, clock):
    return build_app(pay_settings, clock)


@pytest.fixture
def pay_client(pay_app):
    with TestClient(pay_app) as c:
        yield c


@pytest.fixture
def pay_conn(pay_app):
    c = pay_app.state.connect()
    yield c
    c.close()
