"""SQLite access: WAL, foreign keys, explicit write transactions, tiny migration runner."""
from __future__ import annotations

import os
import re
import sqlite3
import time
from contextlib import contextmanager

MIGRATIONS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "migrations")
_NAME = re.compile(r"^\d{3}_[a-z0-9_]+\.sql$")


def connect(path: str) -> sqlite3.Connection:
    d = os.path.dirname(path)
    if d:
        os.makedirs(d, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10, isolation_level=None, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=10000")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


@contextmanager
def tx(conn: sqlite3.Connection):
    """Write transaction: BEGIN IMMEDIATE takes the write lock up front."""
    conn.execute("BEGIN IMMEDIATE")
    try:
        yield conn
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    else:
        conn.execute("COMMIT")


def migrate(conn: sqlite3.Connection, directory: str | None = None) -> list[str]:
    """Apply pending migrations in order; returns the versions applied now. Forward-only."""
    directory = directory or MIGRATIONS_DIR
    conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations ("
                 "version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)")
    done = {r[0] for r in conn.execute("SELECT version FROM schema_migrations")}
    applied = []
    for fname in sorted(os.listdir(directory)):
        if not _NAME.match(fname) or fname in done:
            continue
        with open(os.path.join(directory, fname), encoding="utf-8") as fh:
            sql = fh.read()
        script = (f"BEGIN IMMEDIATE;\n{sql}\n"
                  f"INSERT INTO schema_migrations(version, applied_at) VALUES('{fname}', {int(time.time())});\n"
                  "COMMIT;")
        try:
            conn.executescript(script)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
        applied.append(fname)
    return applied
