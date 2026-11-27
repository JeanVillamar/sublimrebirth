import pytest

from app.config import Settings, ConfigError


def test_defaults_and_env_override():
    s = Settings.from_env({"LICENSE_KEY_PEPPER": "p" * 32})
    assert s.lease_ttl_seconds == 604800
    assert s.trust_proxy is False
    assert s.database_path == "/data/license.db"
    s2 = Settings.from_env({
        "LICENSE_KEY_PEPPER": "p" * 32, "LEASE_TTL_SECONDS": "60",
        "TRUST_PROXY": "true", "RATE_LIMIT_IP_PER_MIN": "3", "LOG_LEVEL": "debug",
    })
    assert s2.lease_ttl_seconds == 60 and s2.trust_proxy is True
    assert s2.rate_limit_ip_per_min == 3 and s2.log_level == "DEBUG"


def test_missing_or_weak_pepper_rejected():
    with pytest.raises(ConfigError):
        Settings.from_env({})
    with pytest.raises(ConfigError):
        Settings.from_env({"LICENSE_KEY_PEPPER": "short"})


def test_bad_integer_rejected():
    with pytest.raises(ConfigError):
        Settings.from_env({"LICENSE_KEY_PEPPER": "p" * 32, "LEASE_TTL_SECONDS": "abc"})


def test_pepper_can_come_from_secret_file(tmp_path):
    f = tmp_path / "pepper"
    f.write_text("s" * 40 + "\n")
    s = Settings.from_env({"LICENSE_KEY_PEPPER_FILE": str(f)})
    assert s.license_key_pepper == "s" * 40
    with pytest.raises(ConfigError):
        Settings.from_env({"LICENSE_KEY_PEPPER_FILE": str(tmp_path / "missing")})


# ---- T10: production pepper guard ---------------------------------------------------------
DEV_PEPPER = "dev-only-pepper-not-for-production-0000"
TEST_PEPPER = "test-pepper-test-pepper-test-pepper"
GOOD = "g" * 48


@pytest.mark.parametrize("bad", [DEV_PEPPER, TEST_PEPPER])
def test_prod_refuses_known_dev_peppers_without_leaking(bad):
    with pytest.raises(ConfigError) as ei:
        Settings.from_env({"APP_ENV": "prod", "LICENSE_KEY_PEPPER": bad})
    assert bad not in str(ei.value)


def test_prod_refuses_short_or_missing_pepper_without_leaking():
    short = "s" * 31
    with pytest.raises(ConfigError) as ei:
        Settings.from_env({"APP_ENV": "prod", "LICENSE_KEY_PEPPER": short})
    assert short not in str(ei.value)
    with pytest.raises(ConfigError):
        Settings.from_env({"APP_ENV": "prod"})


def test_prod_refuses_dev_pepper_from_file_and_accepts_good_file(tmp_path):
    f = tmp_path / "pepper"
    f.write_text(DEV_PEPPER + "\n")
    with pytest.raises(ConfigError) as ei:
        Settings.from_env({"APP_ENV": "prod", "LICENSE_KEY_PEPPER_FILE": str(f)})
    assert DEV_PEPPER not in str(ei.value)
    f.write_text(GOOD + "\n")
    s = Settings.from_env({"APP_ENV": "prod", "LICENSE_KEY_PEPPER_FILE": str(f),
                           "LICENSE_KEY_PEPPER": DEV_PEPPER})  # file wins over the dev fallback
    assert s.license_key_pepper == GOOD


def test_prod_accepts_good_env_pepper_and_dev_is_unchanged():
    assert Settings.from_env({"APP_ENV": "prod", "LICENSE_KEY_PEPPER": GOOD}).license_key_pepper == GOOD
    assert Settings.from_env({"LICENSE_KEY_PEPPER": DEV_PEPPER}).license_key_pepper == DEV_PEPPER
    assert Settings.from_env({"APP_ENV": "dev", "LICENSE_KEY_PEPPER": "p" * 16}).license_key_pepper == "p" * 16


def test_unknown_app_env_rejected():
    with pytest.raises(ConfigError):
        Settings.from_env({"APP_ENV": "staging", "LICENSE_KEY_PEPPER": GOOD})


def test_admin_cli_refuses_in_prod(monkeypatch, tmp_path):
    import io
    from app import admin
    monkeypatch.setenv("APP_ENV", "prod")
    monkeypatch.setenv("LICENSE_KEY_PEPPER", DEV_PEPPER)
    monkeypatch.delenv("LICENSE_KEY_PEPPER_FILE", raising=False)
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "x.db"))
    err = io.StringIO()
    assert admin.main(["customers", "list"], err=err, out=io.StringIO()) == 2
    assert DEV_PEPPER not in err.getvalue() and "config error" in err.getvalue()
    assert not (tmp_path / "x.db").exists()


def test_app_factory_refuses_in_prod(monkeypatch):
    from app.main import create_app
    monkeypatch.setenv("APP_ENV", "prod")
    monkeypatch.setenv("LICENSE_KEY_PEPPER", DEV_PEPPER)
    monkeypatch.delenv("LICENSE_KEY_PEPPER_FILE", raising=False)
    with pytest.raises(ConfigError):
        create_app()
