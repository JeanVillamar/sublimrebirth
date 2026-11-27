"""Read-only restore drill: open the newest backup and check integrity and row counts.

Run inside the runtime image with /backups mounted. Never touches the live database.
"""
import glob
import os
import sqlite3
import sys

backups = sorted(glob.glob(os.environ.get("BACKUP_DIR", "/backups") + "/license-*.db"))
if not backups:
    sys.exit("no backups found")
path = backups[-1]
con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
ok = con.execute("PRAGMA integrity_check").fetchone()[0]
tables = ("customers", "licenses", "activations", "audit_log", "signing_keys")
counts = {t: con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in tables}
print(os.path.basename(path), "integrity:", ok, counts)
sys.exit(0 if ok == "ok" else 1)
