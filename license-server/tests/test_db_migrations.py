import sqlite3

import pytest

from app import db


@pytest.fixture
def conn(tmp_path):
    c = db.connect(str(tmp_path / "t.db"))
    db.migrate(c)
    yield c
    c.close()


def tables(c):
    return {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def test_expected_tables_exist(conn):
    expected = {"customers", "plans", "licenses", "activations", "devices", "payments",
                "audit_log", "signing_keys", "nonces", "schema_migrations"}
    assert expected <= tables(conn)


def test_migrations_apply_twice_idempotently(tmp_path):
    c = db.connect(str(tmp_path / "t.db"))
    first = db.migrate(c)
    second = db.migrate(c)
    assert first and second == []
    n = c.execute("SELECT COUNT(*) FROM schema_migrations").fetchone()[0]
    assert n == len(first)
    assert c.execute("SELECT COUNT(*) FROM plans").fetchone()[0] == 3  # seed not duplicated


def test_pragmas(conn):
    assert conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
    assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1


def test_seed_plans(conn):
    rows = {r["code"]: r["max_devices"] for r in conn.execute("SELECT * FROM plans")}
    assert rows == {"individual": 1, "workshop": 3, "free": 1}


def test_foreign_keys_enforced(conn):
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO licenses(public_id,customer_id,plan_code,key_hash,key_prefix,key_last4,"
                     "status,period,expires_at,created_at) VALUES('x',999,'individual','h','SUBF','1234','active','monthly',1,1)")


def test_unique_license_device(conn):
    conn.execute("INSERT INTO customers(name,email,created_at) VALUES('A','a@x',1)")
    conn.execute("INSERT INTO licenses(public_id,customer_id,plan_code,key_hash,key_prefix,key_last4,"
                 "status,period,expires_at,created_at) VALUES('l1',1,'individual','h','SUBF','1234','active','monthly',9,1)")
    conn.execute("INSERT INTO devices(id,public_key,created_at) VALUES('d1','pk',1)")
    ins = ("INSERT INTO activations(public_id,license_id,device_id,status,created_at) "
           "VALUES(?,1,'d1','active',1)")
    conn.execute(ins, ("a1",))
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(ins, ("a2",))


def test_invalid_status_rejected(conn):
    conn.execute("INSERT INTO customers(name,email,created_at) VALUES('A','a@x',1)")
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO licenses(public_id,customer_id,plan_code,key_hash,key_prefix,key_last4,"
                     "status,period,expires_at,created_at) VALUES('l1',1,'individual','h','S','1','bogus','monthly',1,1)")


def test_tx_rolls_back_on_error(conn):
    with pytest.raises(RuntimeError):
        with db.tx(conn):
            conn.execute("INSERT INTO customers(name,email,created_at) VALUES('A','a@x',1)")
            raise RuntimeError
    assert conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0] == 0
