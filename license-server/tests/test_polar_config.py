import json

import pytest

from app.config import ConfigError, Settings
from conftest import PRODUCT_MAP

BASE = {"LICENSE_KEY_PEPPER": "p" * 32}


def test_polar_disabled_by_default_and_needs_no_secret():
    s = Settings.from_env(BASE)
    assert s.polar_enabled is False and s.polar_product_map == {}
    assert s.allowed_origins == ("https://sublimrebirth.com", "https://www.sublimrebirth.com")


def test_enabled_requires_secret_and_map(tmp_path):
    with pytest.raises(ConfigError):
        Settings.from_env({**BASE, "POLAR_ENABLED": "true"})
    f = tmp_path / "wh"
    f.write_text("whsec_abc\n")
    with pytest.raises(ConfigError):  # secret but no product map
        Settings.from_env({**BASE, "POLAR_ENABLED": "true", "POLAR_WEBHOOK_SECRET_FILE": str(f)})
    s = Settings.from_env({**BASE, "POLAR_ENABLED": "true", "POLAR_WEBHOOK_SECRET_FILE": str(f),
                           "POLAR_PRODUCT_MAP": json.dumps(PRODUCT_MAP)})
    assert s.polar_webhook_secret == "whsec_abc" and s.polar_product_map["prod_ind_month"]["period"] == "month"


def test_product_map_from_file_and_validation(tmp_path):
    f = tmp_path / "map.json"
    f.write_text(json.dumps(PRODUCT_MAP))
    s = Settings.from_env({**BASE, "POLAR_PRODUCT_MAP_FILE": str(f)})
    assert set(s.polar_product_map) == set(PRODUCT_MAP)
    for bad in ('{"p": {"plan_code": "x", "period": "week", "billing": "subscription"}}',
                '{"p": {"plan_code": "x", "period": "month", "billing": "barter"}}',
                '{"p": {"period": "month", "billing": "one_time"}}', "[1]", "not json"):
        with pytest.raises(ConfigError):
            Settings.from_env({**BASE, "POLAR_PRODUCT_MAP": bad})


def test_allowed_origins_rejects_wildcard():
    s = Settings.from_env({**BASE, "ALLOWED_ORIGINS": "https://a.example, https://b.example"})
    assert s.allowed_origins == ("https://a.example", "https://b.example")
    with pytest.raises(ConfigError):
        Settings.from_env({**BASE, "ALLOWED_ORIGINS": "*"})
