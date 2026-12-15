import dataclasses
import hashlib
import json

import pytest

from app import downloads
from app.config import Settings
from app.errors import ApiError
from conftest import INSTALLER_BYTES, INSTALLER_NAME, T0, build_app

pytestmark = pytest.mark.usefixtures("downloads_dir")


def token(pay_settings, **kw):
    return downloads.make_token(pay_settings, INSTALLER_NAME, T0, kw.pop("purpose", "paid"), **kw)


def test_valid_token_streams_installer_as_attachment(pay_client, pay_settings):
    r = pay_client.get(f"/v1/downloads/{token(pay_settings)}")
    assert r.status_code == 200
    assert r.content == INSTALLER_BYTES
    assert r.headers["content-disposition"].startswith("attachment")
    assert INSTALLER_NAME in r.headers["content-disposition"]


def test_expired_token_is_410(pay_client, pay_settings, clock):
    t = token(pay_settings)
    clock.advance(pay_settings.download_link_ttl_seconds + 1)
    r = pay_client.get(f"/v1/downloads/{t}")
    assert r.status_code == 410 and r.json()["error"]["code"] == "download_expired"


def test_tampered_token_is_404(pay_client, pay_settings):
    t = token(pay_settings)
    payload, sig = t.split(".")
    flipped = payload[:-2] + ("AA" if not payload.endswith("AA") else "BB")
    for bad in (f"{flipped}.{sig}", f"{payload}.{sig[:-2]}AA", payload, "x.y", "a" * 3000):
        r = pay_client.get(f"/v1/downloads/{bad}")
        assert r.status_code == 404 and r.json()["error"]["code"] == "download_invalid", bad


def test_other_secret_cannot_forge(pay_client, pay_settings):
    other = dataclasses.replace(pay_settings, download_link_secret="z" * 40)
    t = downloads.make_token(other, INSTALLER_NAME, T0, "paid")
    assert pay_client.get(f"/v1/downloads/{t}").status_code == 404


def test_path_traversal_and_unlisted_files_blocked(pay_client, pay_settings, downloads_dir):
    (downloads_dir / "secret.txt").write_text("nope")
    for name in ("../../etc/passwd", "../license.db", "secret.txt", "downloads.json", "/etc/passwd"):
        t = downloads.make_token(pay_settings, name, T0, "paid")  # correctly signed but not in the manifest
        assert pay_client.get(f"/v1/downloads/{t}").status_code == 404, name
    assert pay_client.get("/v1/downloads/..%2F..%2Fetc%2Fpasswd").status_code == 404


def test_sha256_mismatch_refuses_to_serve(pay_client, pay_settings, downloads_dir):
    (downloads_dir / INSTALLER_NAME).write_bytes(INSTALLER_BYTES + b"tampered")
    r = pay_client.get(f"/v1/downloads/{token(pay_settings)}")
    assert r.status_code == 503 and r.json()["error"]["code"] == "downloads_unavailable"


def test_missing_manifest_gives_no_link_and_503(pay_client, pay_settings, downloads_dir):
    (downloads_dir / "downloads.json").unlink()
    assert downloads.download_url(pay_settings, T0, "free") is None
    assert pay_client.get(f"/v1/downloads/{token(pay_settings)}").status_code == 503


def test_download_url_uses_public_base_and_verifies(pay_settings):
    url = downloads.download_url(pay_settings, T0, "free")
    assert url.startswith("https://licencias.example.test/v1/downloads/")
    payload = downloads.parse_token(pay_settings, url.rsplit("/", 1)[1], T0)
    assert payload["f"] == INSTALLER_NAME and payload["p"] == "free"
    with pytest.raises(ApiError):
        downloads.parse_token(pay_settings, url.rsplit("/", 1)[1], T0 + 10 ** 7)


def test_secret_falls_back_to_pepper_derivation_and_file(tmp_path):
    s = Settings.from_env({"LICENSE_KEY_PEPPER": "p" * 32})
    assert len(s.download_secret_bytes()) == 32
    f = tmp_path / "dl"
    f.write_text("q" * 40 + "\n")
    s2 = Settings.from_env({"LICENSE_KEY_PEPPER": "p" * 32, "DOWNLOAD_LINK_SECRET_FILE": str(f)})
    assert s2.download_link_secret == "q" * 40 and s2.download_secret_bytes() != s.download_secret_bytes()


def test_unreadable_installer_does_not_crash_startup_and_is_not_served(pay_settings, downloads_dir, monkeypatch, caplog):
    import builtins
    real_open = builtins.open

    def deny(path, *a, **kw):
        if str(path).endswith(INSTALLER_NAME):
            raise PermissionError(13, "denied", str(path))
        return real_open(path, *a, **kw)

    monkeypatch.setattr(builtins, "open", deny)
    downloads.verify_at_startup(pay_settings)  # must log, not raise
    with pytest.raises(ApiError) as exc:
        downloads.resolve_file(pay_settings, INSTALLER_NAME)
    assert exc.value.code == "downloads_unavailable"


def test_previous_manifest_entry_keeps_outstanding_links_working(pay_client, pay_settings, downloads_dir):
    old = b"older installer"
    (downloads_dir / "SublimRebirth-0.9.2.exe").write_bytes(old)
    manifest = json.loads((downloads_dir / "downloads.json").read_text())
    manifest["previous"] = {"version": "0.9.2", "file": "SublimRebirth-0.9.2.exe",
                            "sha256": hashlib.sha256(old).hexdigest(), "illustrator": "2023"}
    (downloads_dir / "downloads.json").write_text(json.dumps(manifest))
    t = downloads.make_token(pay_settings, "SublimRebirth-0.9.2.exe", T0, "paid")
    r = pay_client.get(f"/v1/downloads/{t}")
    assert r.status_code == 200 and r.content == old
