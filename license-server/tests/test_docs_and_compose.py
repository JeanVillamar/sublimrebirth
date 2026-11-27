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
