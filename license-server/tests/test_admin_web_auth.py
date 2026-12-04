import io
import subprocess
import sys

import pytest

from app import admin
from app.admin_web import passwords
from app.admin_web.main import create_app as create_admin_app
from app.admin_web.settings import AdminSettings
from app.config import ConfigError
from tests.conftest import ADMIN_LOGIN, ADMIN_PASSWORD, WebClient, csrf_from


# ---- identity allowlist ---------------------------------------------------------------------------------
def test_missing_tailscale_header_is_403(web_app):
    r = WebClient(web_app, login=None).get("/")
    assert r.status_code == 403


def test_foreign_login_is_403_without_detail_leak(web_app):
    r = WebClient(web_app, login="intruder@example.com").get("/login")
    assert r.status_code == 403
    assert "intruder" not in r.text and ADMIN_LOGIN not in r.text


def test_health_is_open_for_container_healthcheck(web_app):
    r = WebClient(web_app, login=None).get("/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}


def test_header_trust_disabled_uses_first_allowed_login(web_settings, admin_settings, clock):
    from dataclasses import replace
    app = create_admin_app(web_settings, replace(admin_settings, trust_tailscale_headers=False))
    app.state.clock = clock
    assert WebClient(app, login=None).get("/login").status_code == 200


# ---- login / session ------------------------------------------------------------------------------------
def test_unauthenticated_redirects_to_login(web):
    r = web.get("/")
    assert r.status_code == 303 and r.headers["location"] == "/login"


def test_wrong_password_fails_without_cookie(web):
    r = web.login("not the password")
    assert r.status_code == 401 and "Contraseña incorrecta" in r.text
    assert "set-cookie" not in r.headers
    assert web.get("/").status_code == 303


def test_login_sets_hardened_cookie_and_opens_dashboard(web):
    r = web.login()
    assert r.status_code == 303 and r.headers["location"] == "/"
    cookie = r.headers["set-cookie"]
    for flag in ("HttpOnly", "Secure", "SameSite=strict", "Path=/"):
        assert flag.lower() in cookie.lower(), flag
    assert web.get("/").status_code == 200


def test_lockout_after_repeated_failures(web, clock):
    for _ in range(3):
        assert web.login("bad").status_code == 401
    assert web.login(ADMIN_PASSWORD).status_code == 429  # locked even with the right password
    clock.advance(901)
    assert web.login(ADMIN_PASSWORD).status_code == 303


def test_session_idle_expiry_and_activity_extends(web, clock):
    web.login()
    clock.advance(1000)
    assert web.get("/").status_code == 200
    clock.advance(1000)  # 2000s since login but only 1000 since last activity
    assert web.get("/").status_code == 200
    clock.advance(1801)
    assert web.get("/").status_code == 303


def test_tampered_or_foreign_cookie_is_rejected(web, web_app):
    web.login()
    name, value = next(iter(web.c.cookies.items()))
    web.c.cookies.clear()
    web.c.cookies.set(name, value[:-3] + ("AAA" if not value.endswith("AAA") else "BBB"))
    assert web.get("/").status_code == 303
    web.c.cookies.clear()
    web.login()
    other = WebClient(web_app, login="other@example.com")
    other.c.cookies.update(web.c.cookies)
    assert other.get("/").status_code == 403  # not in allowlist at all


def test_session_bound_to_the_login_header(web_settings, admin_settings, clock):
    from dataclasses import replace
    s = replace(admin_settings, allowed_logins=(ADMIN_LOGIN, "second@example.com"))
    app = create_admin_app(web_settings, s)
    app.state.clock = clock
    a = WebClient(app)
    a.login()
    b = WebClient(app, login="second@example.com")
    b.c.cookies.update(a.c.cookies)
    assert b.get("/").status_code == 303  # cookie issued to another login is useless


# ---- CSRF -----------------------------------------------------------------------------------------------
def test_login_post_requires_csrf(web):
    assert web.post("/login", data={"password": ADMIN_PASSWORD}).status_code == 403
    assert web.post("/login", data={"password": ADMIN_PASSWORD, "csrf_token": "nope"}).status_code == 403


def test_logout_requires_valid_csrf(web):
    web.login()
    assert web.post("/logout", data={}).status_code == 403
    assert web.post("/logout", data={"csrf_token": "wrong"}).status_code == 403
    r = web.post("/logout", data={"csrf_token": web.csrf("/")})
    assert r.status_code == 303 and r.headers["location"] == "/login"
    assert web.get("/").status_code == 303


# ---- headers --------------------------------------------------------------------------------------------
def test_security_headers_on_every_response(web, web_app):
    responses = [WebClient(web_app, login=None).get("/"), web.get("/login"), web.get("/static/admin.css"),
                 web.get("/nope"), web.login(), web.get("/")]
    for r in responses:
        h = r.headers
        assert h["content-security-policy"] == "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
        assert h["x-content-type-options"] == "nosniff"
        assert h["referrer-policy"] == "no-referrer"
        assert "no-store" in h["cache-control"]


# ---- prod guard -----------------------------------------------------------------------------------------
def _env(tmp_path, **over):
    h = tmp_path / "hash"
    h.write_text(passwords.hash_password("p" * 14, n=2 ** 4) + "\n")
    s = tmp_path / "secret"
    s.write_bytes(b"s" * 40)
    env = {"APP_ENV": "prod", "ADMIN_ALLOWED_LOGINS": "a@example.com, b@example.com",
           "ADMIN_PASSWORD_HASH_FILE": str(h), "ADMIN_SESSION_SECRET_FILE": str(s)}
    env.update(over)
    return {k: v for k, v in env.items() if v is not None}


def test_from_env_reads_files_and_parses_logins(tmp_path):
    a = AdminSettings.from_env(_env(tmp_path))
    assert a.allowed_logins == ("a@example.com", "b@example.com")
    assert a.password_hash.startswith("scrypt$") and len(a.session_secret) == 40
    assert a.session_idle_seconds == 1800 and a.trust_tailscale_headers is True


@pytest.mark.parametrize("over", [
    {"ADMIN_PASSWORD_HASH_FILE": None},
    {"ADMIN_PASSWORD_HASH_FILE": "/nonexistent/hash"},
    {"ADMIN_SESSION_SECRET_FILE": None},
    {"ADMIN_SESSION_SECRET_FILE": "/nonexistent/secret"},
    {"ADMIN_ALLOWED_LOGINS": ""},
    {"ADMIN_ALLOWED_LOGINS": None},
    {"ADMIN_TRUST_TAILSCALE_HEADERS": "false"},
])
def test_prod_guard_refuses(tmp_path, over):
    with pytest.raises(ConfigError):
        AdminSettings.from_env(_env(tmp_path, **over))


def test_prod_guard_refuses_short_secret_and_bad_hash(tmp_path):
    env = _env(tmp_path)
    open(env["ADMIN_SESSION_SECRET_FILE"], "wb").write(b"short")
    with pytest.raises(ConfigError):
        AdminSettings.from_env(env)
    env = _env(tmp_path)
    open(env["ADMIN_PASSWORD_HASH_FILE"], "w").write("plaintext-password\n")
    with pytest.raises(ConfigError):
        AdminSettings.from_env(env)


def test_dev_mode_is_lenient(tmp_path):
    a = AdminSettings.from_env({"APP_ENV": "dev", "ADMIN_ALLOWED_LOGINS": "dev@example.com"})
    assert a.password_hash == "" and len(a.session_secret) >= 32  # ephemeral secret, login impossible
    with pytest.raises(ConfigError):
        AdminSettings.from_env({"APP_ENV": "dev", "ADMIN_ALLOWED_LOGINS": ""})


# ---- password hashing + CLI helper ---------------------------------------------------------------------
def test_password_hash_format_and_verify():
    h = passwords.hash_password("a long enough password", n=2 ** 4)
    scheme, n, r, p, salt, digest = h.split("$")
    assert scheme == "scrypt" and (n, r, p) == ("16", "8", "1") and salt and digest
    assert passwords.verify_password("a long enough password", h)
    assert not passwords.verify_password("another password!!", h)
    assert not passwords.verify_password("x", "garbage") and not passwords.verify_password("x", "")
    assert h != passwords.hash_password("a long enough password", n=2 ** 4)  # random salt


def _cli(*pw):
    answers = iter(pw)
    out, err = io.StringIO(), io.StringIO()
    code = admin.main(["admin-password-hash"], out=out, err=err, getpass_fn=lambda prompt="": next(answers))
    return code, out.getvalue(), err.getvalue()


def test_cli_prints_only_the_hash_line():
    code, out, err = _cli("twelve chars ok", "twelve chars ok")
    assert code == 0 and out.count("\n") == 1 and out.startswith("scrypt$")
    assert "twelve" not in out + err
    assert passwords.verify_password("twelve chars ok", out.strip())


def test_cli_rejects_mismatch_and_short_passwords():
    code, out, err = _cli("twelve chars ok", "different pass!!")
    assert code == 2 and out == "" and "no coinciden" in err.lower()
    code, out, err = _cli("short", "short")
    assert code == 2 and out == ""


# ---- API app stays free of admin routes ----------------------------------------------------------------
def test_api_app_has_no_admin_routes_or_imports(client):
    for path in ("/login", "/", "/customers", "/licenses", "/static/admin.css"):
        assert client.get(path).status_code == 404
    out = subprocess.run([sys.executable, "-c",
                          "import sys; import app.main; print(any(m.startswith('app.admin_web') for m in sys.modules))"],
                         capture_output=True, text=True, env={"PYTHONPATH": "."})
    assert out.stdout.strip() == "False", out.stderr
