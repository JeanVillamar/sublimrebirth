import dataclasses

import pytest
from fastapi.testclient import TestClient

from app.config import ConfigError, Settings
from conftest import build_app

HDRS = "X-Device-Id, X-Timestamp, X-Nonce, X-Signature, Content-Type"


def preflight(client, origin="null", path="/v1/activate", method="POST", headers=HDRS):
    return client.options(path, headers={"Origin": origin, "Access-Control-Request-Method": method,
                                         "Access-Control-Request-Headers": headers})


def test_default_origin_is_null_for_cep_panel():
    s = Settings.from_env({"LICENSE_KEY_PEPPER": "p" * 32})
    assert s.cors_allow_origins == ("null",)


def test_env_parsing_and_wildcard_rejected():
    s = Settings.from_env({"LICENSE_KEY_PEPPER": "p" * 32, "CORS_ALLOW_ORIGINS": " null , https://a.example "})
    assert s.cors_allow_origins == ("null", "https://a.example")
    assert Settings.from_env({"LICENSE_KEY_PEPPER": "p" * 32, "CORS_ALLOW_ORIGINS": ""}).cors_allow_origins == ()
    with pytest.raises(ConfigError):
        Settings.from_env({"LICENSE_KEY_PEPPER": "p" * 32, "CORS_ALLOW_ORIGINS": "*"})


def test_preflight_allowed_for_null_origin(client):
    r = preflight(client)
    assert r.status_code == 204
    assert r.headers["access-control-allow-origin"] == "null"
    assert set(m.strip() for m in r.headers["access-control-allow-methods"].split(",")) == {"GET", "POST", "OPTIONS"}
    allowed = r.headers["access-control-allow-headers"].lower()
    for h in ("x-device-id", "x-timestamp", "x-nonce", "x-signature", "content-type"):
        assert h in allowed
    assert "access-control-allow-credentials" not in r.headers
    assert "origin" in r.headers["vary"].lower()


def test_preflight_rejected_for_other_origin_and_disallowed_header(client):
    r = preflight(client, origin="https://evil.example")
    assert r.status_code == 403 and "access-control-allow-origin" not in r.headers
    r = preflight(client, headers="X-Evil")
    assert r.status_code == 403 and "access-control-allow-origin" not in r.headers
    r = preflight(client, method="DELETE")
    assert r.status_code == 403


def test_actual_response_carries_cors_headers_for_allowed_origin(client):
    r = client.get("/v1/keys", headers={"Origin": "null"})
    assert r.status_code == 200 and r.headers["access-control-allow-origin"] == "null"
    assert "retry-after" in r.headers["access-control-expose-headers"].lower()
    r = client.post("/v1/renew", content=b"{}", headers={"Origin": "null"})  # error envelope also gets headers
    assert r.status_code >= 400 and r.headers["access-control-allow-origin"] == "null"


def test_no_cors_headers_for_other_origins_or_no_origin(client):
    assert "access-control-allow-origin" not in client.get("/v1/keys", headers={"Origin": "https://evil.example"}).headers
    assert "access-control-allow-origin" not in client.get("/v1/keys").headers


def test_cors_limited_to_v1(client):
    assert "access-control-allow-origin" not in client.get("/health", headers={"Origin": "null"}).headers
    r = preflight(client, path="/health", method="GET", headers="")
    assert "access-control-allow-origin" not in r.headers


def test_custom_origin_via_settings(settings, clock):
    s = dataclasses.replace(settings, cors_allow_origins=("https://panel.example",))
    with TestClient(build_app(s, clock)) as c:
        assert preflight(c, origin="https://panel.example").status_code == 204
        assert preflight(c, origin="null").status_code == 403


def test_empty_allowlist_disables_cors(settings, clock):
    s = dataclasses.replace(settings, cors_allow_origins=())
    with TestClient(build_app(s, clock)) as c:
        assert "access-control-allow-origin" not in c.get("/v1/keys", headers={"Origin": "null"}).headers
