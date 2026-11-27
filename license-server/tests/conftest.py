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
