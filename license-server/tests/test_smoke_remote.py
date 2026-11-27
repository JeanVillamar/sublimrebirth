"""T11: scripts/smoke_remote.py against a real local uvicorn server running in a thread."""
import io
import socket
import threading
import time

import pytest
import uvicorn

from scripts import smoke_remote as smoke


@pytest.fixture
def live(app, clock):
    clock.t = time.time()  # the script signs with the real clock; align the in-process server
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error"))
    t = threading.Thread(target=server.run, daemon=True)
    t.start()
    for _ in range(100):
        if server.started:
            break
        time.sleep(0.05)
    assert server.started
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    t.join(timeout=5)


def active_count(conn):
    return conn.execute("SELECT COUNT(*) FROM activations WHERE status='active'").fetchone()[0]


def test_passes_against_real_app_and_frees_seat(live, issue, conn):
    key, _ = issue()
    out = io.StringIO()
    assert smoke.run(live, key, out=out) == 0
    text = out.getvalue()
    for step in ("GET /health", "GET /v1/keys", "POST /v1/activate", "verify lease", "activate idempotent",
                 "POST /v1/renew", "GET /v1/status", "POST /v1/deactivate"):
        assert step in text
    assert "FAIL" not in text and "OVERALL: PASS" in text
    assert active_count(conn) == 0


def test_secrets_are_masked(live, issue):
    key, _ = issue()
    out = io.StringIO()
    smoke.run(live, key, out=out)
    assert key not in out.getvalue()
    assert key[:4] + "-****" in out.getvalue()


def test_unknown_key_fails_clearly(live, issue):
    key, _ = issue()
    bad = key[:-1] + ("0" if key[-1] != "0" else "1")
    out = io.StringIO()
    assert smoke.run(live, bad, out=out) == 1
    assert "api_error" in out.getvalue() and "OVERALL: FAIL" in out.getvalue()
    assert "service_unavailable" not in out.getvalue()


def test_deactivates_in_finally_when_a_later_step_fails(live, issue, conn, monkeypatch):
    key, _ = issue()
    monkeypatch.setattr(smoke, "check_lease", lambda *a, **k: (False, "forced"))
    out = io.StringIO()
    assert smoke.run(live, key, out=out) == 1
    assert "POST /v1/deactivate" in out.getvalue()
    assert active_count(conn) == 0


def test_unreachable_url_reports_service_unavailable():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    out = io.StringIO()
    assert smoke.run(f"http://127.0.0.1:{port}", "SUBF-AAAA-BBBB-CCCC-DDDD", timeout=2, out=out) == 1
    assert "service_unavailable" in out.getvalue()
    assert "api_error" not in out.getvalue()


def test_lease_token_never_printed(live, issue, monkeypatch):
    key, _ = issue()
    seen = []
    real = smoke.check_lease
    monkeypatch.setattr(smoke, "check_lease", lambda t, *a, **k: (seen.append(t), real(t, *a, **k))[1])
    out = io.StringIO()
    smoke.run(live, key, out=out)
    assert seen and all(tok not in out.getvalue() for tok in seen)


def test_canonical_string_matches_server():
    from app import security
    args = ("POST", "/v1/renew", b'{"a":1}', "1800000000", "abc")
    assert smoke.canonical_string(*args) == security.canonical_string(*args)


def test_main_requires_key(monkeypatch, capsys):
    monkeypatch.delenv("SMOKE_LICENSE_KEY", raising=False)
    assert smoke.main(["--base-url", "http://x"]) == 2


def test_main_reads_key_from_env(monkeypatch):
    seen = {}
    monkeypatch.setattr(smoke, "run", lambda url, key, timeout=10.0, out=None: seen.update(url=url, key=key) or 0)
    monkeypatch.setenv("SMOKE_LICENSE_KEY", "SUBF-AAAA-BBBB-CCCC-DDDD")
    assert smoke.main(["--base-url", "http://x"]) == 0 and seen["key"].startswith("SUBF")
