import io
import os
import subprocess
import sys

import pytest

from app import admin, backup, db, signing
from tests.conftest import T0
from tests.helpers import Device

DAY = 86400


def test_backup_creates_consistent_copy(client, issue, clock, settings, tmp_path):
    key, _ = issue()
    Device().activate(client, key, clock())
    path = backup.create_backup(settings.database_path, str(tmp_path / "bk"), clock())
    assert os.path.basename(path).startswith("license-") and path.endswith(".db")
    c = db.connect(path)
    assert c.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    assert c.execute("SELECT COUNT(*) FROM activations").fetchone()[0] == 1
    assert oct(os.stat(path).st_mode & 0o777) == "0o600"


def test_retention_removes_only_backups_older_than_14_days(tmp_path, settings, client):
    d = tmp_path / "bk"
    d.mkdir()
    old = d / "license-20200101T000000Z.db"
    old.write_bytes(b"x")
    keep = d / "license-20270110T000000Z.db"  # newer than 'now' - 14d
    keep.write_bytes(b"x")
    other = d / "notes.txt"
    other.write_text("keep me")
    backup.create_backup(settings.database_path, str(d), T0)
    left = sorted(os.listdir(d))
    assert old.name not in left and keep.name in left and "notes.txt" in left


def test_restore_after_corruption_keeps_data_and_leases_valid(app, client, issue, clock, settings, tmp_path):
    key, _ = issue()
    dev = Device()
    r = dev.activate(client, key, clock())
    lease = r.json()["lease"]
    bdir = str(tmp_path / "bk")
    path = backup.create_backup(settings.database_path, bdir, clock())
    # disaster: DB overwritten with garbage and WAL leftovers
    for suffix in ("", "-wal", "-shm"):
        if os.path.exists(settings.database_path + suffix):
            os.remove(settings.database_path + suffix)
    with open(settings.database_path, "wb") as fh:
        fh.write(b"this is not a sqlite database" * 100)
    with pytest.raises(Exception):
        c = db.connect(settings.database_path)
        c.execute("SELECT * FROM licenses").fetchall()
    backup.restore_backup(path, settings.database_path, clock())
    c = db.connect(settings.database_path)
    assert c.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    assert c.execute("SELECT COUNT(*) FROM licenses").fetchone()[0] == 1
    keys = {k["kid"]: k["public_key"] for k in signing.list_public_keys(c)}
    assert signing.verify_lease(lease, keys)["device_id"] == dev.device_id   # old lease still verifies
    # the service works again on the restored DB: same device renews with the same activation
    rr = dev.request(client, "POST", "/v1/renew", {"activation_id": r.json()["activation_id"]}, clock())
    assert rr.status_code == 200
    assert os.path.exists(settings.database_path + ".pre-restore")


def test_restore_refuses_corrupt_backup(tmp_path, settings, client):
    bad = tmp_path / "license-20300101T000000Z.db"
    bad.write_bytes(b"garbage" * 500)
    before = open(settings.database_path, "rb").read()
    with pytest.raises(backup.BackupError):
        backup.restore_backup(str(bad), settings.database_path, T0)
    assert open(settings.database_path, "rb").read() == before


def test_admin_backup_command(settings, client, tmp_path):
    out = io.StringIO()
    code = admin.main(["backup", "--dir", str(tmp_path / "b2")], settings=settings, now=T0, out=out)
    assert code == 0 and "backup written" in out.getvalue()
    assert len(os.listdir(tmp_path / "b2")) == 1


def _script_env(settings, bdir):
    env = dict(os.environ, DATABASE_PATH=settings.database_path, BACKUP_DIR=str(bdir),
               SIGNING_KEY_DIR=settings.signing_key_dir, LICENSE_KEY_PEPPER=settings.license_key_pepper)
    return env


def test_backup_and_restore_scripts_roundtrip(client, issue, clock, settings, tmp_path):
    key, _ = issue()
    Device().activate(client, key, clock())
    bdir = tmp_path / "bk"
    env = _script_env(settings, bdir)
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    r = subprocess.run(["sh", os.path.join(root, "scripts", "backup.sh")], env=env, cwd=root,
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    files = sorted(os.listdir(bdir))
    assert len(files) == 1
    os.remove(settings.database_path)
    r = subprocess.run(["sh", os.path.join(root, "scripts", "restore.sh"), str(bdir / files[0])], env=env, cwd=root,
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stderr + r.stdout
    c = db.connect(settings.database_path)
    assert c.execute("SELECT COUNT(*) FROM activations").fetchone()[0] == 1


def test_restore_script_requires_argument(settings, tmp_path):
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    r = subprocess.run(["sh", os.path.join(root, "scripts", "restore.sh")], env=_script_env(settings, tmp_path),
                       cwd=root, capture_output=True, text=True)
    assert r.returncode != 0
