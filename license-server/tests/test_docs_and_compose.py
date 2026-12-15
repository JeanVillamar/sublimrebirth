import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(*p):
    with open(os.path.join(ROOT, *p), encoding="utf-8") as fh:
        return fh.read()


def test_required_docs_exist_and_are_nonempty():
    for rel in ("README.md", "docs/API.md", "docs/DEPLOY.md", "docs/PRIMERAS-LICENCIAS.md", "docs/cep-integration.md"):
        assert len(read(rel)) > 1500, rel


def test_readme_has_status_table_with_pending_items():
    t = read("README.md")
    for word in ("Implemented", "Tested locally", "Pending", "Cloudflare", "external-machine", "admin web UI",
                 "off-site"):
        assert word in t, word


def test_api_doc_lists_every_error_code_and_endpoint():
    from app.errors import HTTP_STATUS
    t = read("docs/API.md")
    for code in HTTP_STATUS:
        assert code in t, code
    for ep in ("/health", "/v1/keys", "/v1/activate", "/v1/renew", "/v1/deactivate", "/v1/status"):
        assert ep in t, ep


def test_base_compose_is_local_only_and_named():
    c = read("docker-compose.yml")
    assert re.search(r"^name: subliflow-license$", c, re.M)
    assert "127.0.0.1:8080:8080" in c and "0.0.0.0:8080" not in c
    assert "mysql" not in c.lower()
    assert "max-size" in c and "max-file" in c and "restart: unless-stopped" in c


def test_prod_override_has_no_inline_secrets():
    c = read("docker-compose.prod.example.yml")
    assert "env_file" in c and "127.0.0.1" in c and "0.0.0.0" not in c
    assert not re.search(r"LICENSE_KEY_PEPPER\s*[:=]\s*\S", c.replace("LICENSE_KEY_PEPPER_FILE", ""))


def test_env_example_contains_only_placeholders():
    t = read(".env.example")
    assert "CHANGE_ME" in t
    assert not re.search(r"[0-9a-f]{40,}", t)


def test_app_env_wired_in_compose_override_and_plan():
    assert "APP_ENV: ${APP_ENV:-dev}" in read("docker-compose.yml")
    assert re.search(r"APP_ENV:\s*prod", read("docker-compose.prod.example.yml"))
    assert "APP_ENV=prod" in read("docs", "DEPLOY-SRV01-PLAN.md")


def test_smoke_script_documented():
    assert "scripts/smoke_remote.py" in read("docs", "DEPLOY-SRV01-PLAN.md")
    assert "NOT yet run against the server" in read("README.md")


# ---- admin web deploy assets ---------------------------------------------------------------------------
def service_block(text, name):
    m = re.search(rf"^  {re.escape(name)}:\n((?:    .*\n|\n)+)", text, re.M)
    assert m, f"service {name} not found"
    return m.group(1)


def test_base_compose_has_hardened_admin_web_service():
    b = service_block(read("docker-compose.yml"), "admin-web")
    assert "app.admin_web.main:app" in b and "0.0.0.0" in b and "8081" in b
    assert '"127.0.0.1:8081:8081"' in b
    for needle in ("read_only: true", "tmpfs: [/tmp]", "cap_drop: [ALL]", "no-new-privileges:true", "healthcheck:",
                   "max-size", "max-file", "license_data:/data", "restart: unless-stopped", "--no-access-log"):
        assert needle in b, needle
    assert "license_keys" not in b  # issuing a license needs no signing keys
    assert "ports" in b and "0.0.0.0:8081" not in b


def test_srv01_override_wires_admin_web_secrets_by_path_only():
    t = read("docker-compose.srv01.yml")
    b = service_block(t, "admin-web")
    assert "/etc/subliflow-license/admin-web.env" in b
    for secret in ("license_key_pepper", "admin_password_hash", "admin_session_secret"):
        assert secret in b and re.search(rf"^  {secret}:\n    file: /etc/subliflow-license/", t, re.M)
    assert "ADMIN_PASSWORD_HASH_FILE: /run/secrets/admin_password_hash" in t
    assert "ADMIN_SESSION_SECRET_FILE: /run/secrets/admin_session_secret" in t
    assert "license_keys" not in b and not re.search(r"scrypt\$|[0-9a-f]{40,}", t)


def test_cloudflared_ingress_does_not_reach_admin_web():
    t = read("docker-compose.srv01.yml")
    cf = service_block(t, "cloudflared")
    assert "admin-web" not in cf and "8081" not in cf and "api: {condition: service_healthy}" in cf


def test_admin_web_doc_is_spanish_complete_and_marked_not_executed():
    d = read("docs", "ADMIN-WEB.md")
    for needle in ("Cómo emitir una licencia", "Cambio de computadora", "Renovaciones", "NO ejecutado",
                   "admin-password-hash", "openssl rand", "10001", "0400", "tailscale serve --bg --https=8443",
                   "http://127.0.0.1:8081", "docker compose", "up -d admin-web", "Reversa", "Tailscale-User-Login"):
        assert needle in d, needle
    assert not re.search(r"scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9_-]{10,}|[0-9a-f]{40,}", d)


def test_docs_point_to_admin_web_guide():
    assert "ADMIN-WEB.md" in read("README.md")
    assert "ADMIN-WEB.md" in read("docs", "DEPLOY-SRV01-PLAN.md")
    assert "ADMIN-WEB.md" in read("docs", "DEPLOY.md")


# ---- downloads / payments wiring -----------------------------------------------------------------------
def test_api_mounts_downloads_read_only_and_srv01_wires_secrets_by_path_only():
    assert "license_downloads:/srv/downloads:ro" in service_block(read("docker-compose.yml"), "api")
    t = read("docker-compose.srv01.yml")
    api = service_block(t, "api")
    assert "/opt/kuskatech/clients/subliflow-license/downloads:/srv/downloads:ro" in api
    for secret in ("download_link_secret", "polar_webhook_secret", "polar_product_map"):
        assert secret in api and re.search(rf"^  {secret}:\n    file: /etc/subliflow-license/", t, re.M)
    assert "DOWNLOAD_LINK_SECRET_FILE: /run/secrets/download_link_secret" in api
    assert "polar_webhook_secret" not in service_block(t, "admin-web") and "whsec_" not in t


def test_srv01_admin_cli_disables_polar_it_has_no_secrets_for():
    # admin shares api.env (POLAR_ENABLED=true) but gets no Polar secrets; without the override every admin
    # command (backup, anonymize, ...) dies with "POLAR_ENABLED=true requires POLAR_WEBHOOK_SECRET_FILE".
    admin = service_block(read("docker-compose.srv01.yml"), "admin")
    assert "env_file: [/etc/subliflow-license/api.env]" in admin
    assert re.search(r'^\s+POLAR_ENABLED: "false"$', admin, re.M)
    assert "polar_webhook_secret" not in admin

def test_pagos_guide_is_spanish_complete_and_has_no_secrets():
    d = read("docs", "PAGOS.md")
    for needle in ("sandbox.polar.sh", "https://licencias.sublimrebirth.com/v1/webhooks/polar",
                   "https://sublimrebirth.com/gracias?checkout_id={CHECKOUT_ID}", "read -rs", "POLAR_PRODUCT_MAP",
                   "downloads.json", "/etc/subliflow-license/polar-webhook-secret", "NO ejecutado", "already_registered"):
        assert needle in d, needle
    assert "PAGOS.md" in read("README.md") and not re.search(r"whsec_[A-Za-z0-9+/=]{10,}|[0-9a-f]{40,}", d)


def test_docs_cover_period_source_refund_protocol_and_anonymize():
    pagos, web = read("docs", "PAGOS.md"), read("docs", "ADMIN-WEB.md").lower()
    for needle in ("recurring_interval", "polar.period_mismatch", "Protocolo de reembolso", "customers anonymize"):
        assert needle in pagos, needle
    for needle in ("anonimizar cliente", "no se puede deshacer", "customers anonymize", "pagos se conservan"):
        assert needle in web, needle


def test_pagos_commands_are_runnable_as_written():
    pagos = read("docs", "PAGOS.md")
    assert "python -m app.admin" not in pagos  # the host has neither the pepper nor the production database
    assert "docker compose run --rm admin customers anonymize" in pagos
    assert "(\n  cd /opt/kuskatech/clients/subliflow-license/downloads" in pagos  # subshell: cd must not leak
    assert 'logs --since "$RESTARTED_AT" api' in pagos and "RESTARTED_AT=$(date -u" in pagos
    assert 'grep -Ei "no downloads manifest|installer is not servable|does not match its manifest"' in pagos
    assert '"installer|downloads|manifest"' not in pagos  # the broad word would match healthy startup lines
    assert '"previous"' in pagos  # keep the previous installer entry while outstanding links live
