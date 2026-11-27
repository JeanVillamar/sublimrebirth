import json
import os
import stat

import pytest

from app import db, signing
from app.util import b64u_decode, b64u_encode


@pytest.fixture
def env(tmp_path):
    conn = db.connect(str(tmp_path / "t.db"))
    db.migrate(conn)
    kdir = tmp_path / "keys"
    kdir.mkdir()
    return conn, str(kdir)


PAYLOAD = {"v": 1, "license_id": "l", "status": "active"}


def keyset(conn):
    return {k["kid"]: k["public_key"] for k in signing.list_public_keys(conn)}


def test_generate_stores_public_in_db_private_in_file_0600(env):
    conn, kdir = env
    kid = signing.generate_key(conn, kdir, now=100)
    path = os.path.join(kdir, kid + ".key")
    assert stat.S_IMODE(os.stat(path).st_mode) == 0o600
    row = conn.execute("SELECT * FROM signing_keys WHERE kid=?", (kid,)).fetchone()
    assert row["status"] == "active"
    private = open(path).read().strip()
    assert private not in json.dumps([dict(r) for r in conn.execute("SELECT * FROM signing_keys")])


def test_sign_verify_roundtrip(env):
    conn, kdir = env
    signing.generate_key(conn, kdir, now=1)
    signer = signing.Signer.load(conn, kdir)
    token = signer.sign(PAYLOAD)
    assert signing.verify_lease(token, keyset(conn))["license_id"] == "l"
    assert json.loads(b64u_decode(token.split(".")[0]))["kid"] == signer.kid


def test_tampered_payload_rejected(env):
    conn, kdir = env
    signing.generate_key(conn, kdir, now=1)
    token = signing.Signer.load(conn, kdir).sign(PAYLOAD)
    p, s = token.split(".")
    evil = json.loads(b64u_decode(p))
    evil["status"] = "hacked"
    forged = b64u_encode(json.dumps(evil, sort_keys=True, separators=(",", ":")).encode()) + "." + s
    with pytest.raises(signing.LeaseError):
        signing.verify_lease(forged, keyset(conn))


def test_tampered_signature_and_malformed_rejected(env):
    conn, kdir = env
    signing.generate_key(conn, kdir, now=1)
    token = signing.Signer.load(conn, kdir).sign(PAYLOAD)
    p, s = token.split(".")
    bad = p + "." + ("A" if s[0] != "A" else "B") + s[1:]
    for t in (bad, "garbage", "a.b.c", "", p + "."):
        with pytest.raises(signing.LeaseError):
            signing.verify_lease(t, keyset(conn))


def test_unknown_kid_rejected(env):
    conn, kdir = env
    signing.generate_key(conn, kdir, now=1)
    token = signing.Signer.load(conn, kdir).sign(PAYLOAD)
    with pytest.raises(signing.LeaseError):
        signing.verify_lease(token, {})


def test_key_rotation_old_kid_still_verifies(env):
    conn, kdir = env
    k1 = signing.generate_key(conn, kdir, now=1)
    old_token = signing.Signer.load(conn, kdir).sign(PAYLOAD)
    k2 = signing.generate_key(conn, kdir, now=2)
    signing.retire_key(conn, k1)
    signer = signing.Signer.load(conn, kdir)
    assert signer.kid == k2
    keys = keyset(conn)
    assert set(keys) == {k1, k2}
    assert signing.verify_lease(old_token, keys)["status"] == "active"
    assert signing.verify_lease(signer.sign(PAYLOAD), keys)
    statuses = {k["kid"]: k["status"] for k in signing.list_public_keys(conn)}
    assert statuses == {k1: "retired", k2: "active"}


def test_signer_without_active_key_errors(env):
    conn, kdir = env
    with pytest.raises(signing.SigningError):
        signing.Signer.load(conn, kdir)
