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
