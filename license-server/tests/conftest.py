import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

PEPPER = "test-pepper-test-pepper-test-pepper"


@pytest.fixture
def settings(tmp_path):
    keys = tmp_path / "keys"
    keys.mkdir()
    return Settings(
        database_path=str(tmp_path / "license.db"),
        signing_key_dir=str(keys),
        license_key_pepper=PEPPER,
    )


@pytest.fixture
def app(settings):
    return create_app(settings)


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c
