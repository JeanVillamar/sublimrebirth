"""Online SQLite backups (sqlite3 backup API), integrity verification, retention and restore.

Covers the database only. The signing key files (SIGNING_KEY_DIR) and LICENSE_KEY_PEPPER are separate
secrets and must be backed up separately (see docs/DEPLOY.md).
"""
from __future__ import annotations

import os
import re
import shutil
import sqlite3
import sys
import time

RETENTION_DAYS = 14
_NAME = re.compile(r"^license-(\d{8}T\d{6}Z)\.db$")


class BackupError(Exception):
    pass


def _stamp(now: int) -> str:
    return time.strftime("%Y%m%dT%H%M%SZ", time.gmtime(now))


def _parse_stamp(name: str):
    m = _NAME.match(name)
    if not m:
        return None
    import calendar
    return calendar.timegm(time.strptime(m.group(1), "%Y%m%dT%H%M%SZ"))


def check_integrity(path: str) -> None:
    try:
        c = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
        try:
            res = c.execute("PRAGMA integrity_check").fetchone()[0]
        finally:
            c.close()
    except sqlite3.DatabaseError as e:
        raise BackupError(f"not a valid SQLite database: {e}") from None
    if res != "ok":
        raise BackupError(f"integrity_check failed: {res}")


def create_backup(db_path: str, dest_dir: str, now: int) -> str:
    os.makedirs(dest_dir, exist_ok=True)
    dest = os.path.join(dest_dir, f"license-{_stamp(now)}.db")
    tmp = dest + ".partial"
    src = sqlite3.connect(db_path)
    try:
        out = sqlite3.connect(tmp)
        try:
            src.backup(out)
            out.execute("PRAGMA journal_mode=DELETE")  # single self-contained file, no -wal/-shm
        finally:
            out.close()
    finally:
        src.close()
    try:
        check_integrity(tmp)
    except BackupError:
        os.remove(tmp)
        raise
    os.chmod(tmp, 0o600)
    os.replace(tmp, dest)
    prune(dest_dir, now)
    return dest


def prune(dest_dir: str, now: int) -> list[str]:
    removed = []
    cutoff = now - RETENTION_DAYS * 86400
    for name in os.listdir(dest_dir):
        ts = _parse_stamp(name)
        if ts is not None and ts < cutoff:
            os.remove(os.path.join(dest_dir, name))
            removed.append(name)
    return removed


def restore_backup(backup_path: str, db_path: str, now: int) -> None:
    """Verify the backup, move the current DB aside (.pre-restore), then put the backup in place."""
    check_integrity(backup_path)
    staged = db_path + ".restoring"
    shutil.copyfile(backup_path, staged)
    os.chmod(staged, 0o600)
    if os.path.exists(db_path):
        shutil.copyfile(db_path, db_path + ".pre-restore")
    for suffix in ("-wal", "-shm"):
        if os.path.exists(db_path + suffix):
            os.remove(db_path + suffix)
    os.replace(staged, db_path)
    check_integrity(db_path)


def main(argv=None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    db_path = os.environ.get("DATABASE_PATH", "/data/license.db")
    try:
        if argv[:1] == ["create"]:
            print(create_backup(db_path, os.environ.get("BACKUP_DIR", "/backups"), int(time.time())))
            return 0
        if argv[:1] == ["restore"] and len(argv) == 2:
            restore_backup(argv[1], db_path, int(time.time()))
            print("restored", argv[1], "->", db_path)
            return 0
    except (BackupError, OSError, sqlite3.Error) as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    print("usage: python -m app.backup create | restore <backup.db>", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
