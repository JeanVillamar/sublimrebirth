CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE plans (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  max_devices INTEGER NOT NULL CHECK (max_devices >= 1),
  features_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE licenses (
  id INTEGER PRIMARY KEY,
  public_id TEXT NOT NULL UNIQUE,            -- opaque id placed in leases
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  plan_code TEXT NOT NULL REFERENCES plans(code),
  key_hash TEXT NOT NULL UNIQUE,             -- HMAC-SHA256(pepper, key); the key itself is never stored
  key_prefix TEXT NOT NULL,
  key_last4 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','suspended','revoked')),
  period TEXT NOT NULL CHECK (period IN ('monthly','annual')),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,                       -- sha256(device public key) hex
  public_key TEXT NOT NULL,                  -- base64url Ed25519 public key
  created_at INTEGER NOT NULL
);

CREATE TABLE activations (
  id INTEGER PRIMARY KEY,
  public_id TEXT NOT NULL UNIQUE,
  license_id INTEGER NOT NULL REFERENCES licenses(id),
  device_id TEXT NOT NULL REFERENCES devices(id),
  label TEXT,
  app_version TEXT,
  request_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('active','deactivated')),
  created_at INTEGER NOT NULL,
  last_renewed_at INTEGER,
  last_client_time_hint INTEGER,
  deactivated_at INTEGER,
  UNIQUE (license_id, device_id)
);
CREATE INDEX idx_activations_license ON activations(license_id, status);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY,
  license_id INTEGER NOT NULL REFERENCES licenses(id),
  amount_text TEXT NOT NULL,
  currency TEXT NOT NULL,
  reference TEXT,
  period TEXT NOT NULL CHECK (period IN ('monthly','annual')),
  verified_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_audit_ts ON audit_log(ts);

CREATE TABLE signing_keys (
  kid TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,                  -- base64url raw Ed25519 public key
  status TEXT NOT NULL CHECK (status IN ('active','retired')),
  created_at INTEGER NOT NULL
);

CREATE TABLE nonces (
  device_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, nonce)
);
CREATE INDEX idx_nonces_exp ON nonces(expires_at);
