-- Polar fulfillment: webhook replay table, fulfilled orders, and one-time key claims.
-- The full license key is never stored in clear: checkout_claims.key_enc is AES-GCM ciphertext, wiped on first reveal/expiry.
CREATE TABLE polar_webhook_events (
  webhook_id TEXT PRIMARY KEY,               -- Standard Webhooks `webhook-id`; a repeat is a replay
  event_type TEXT NOT NULL,
  received_at INTEGER NOT NULL
);

CREATE TABLE polar_orders (
  order_id TEXT PRIMARY KEY,                 -- Polar order id: fulfillment is idempotent on it
  license_id INTEGER NOT NULL REFERENCES licenses(id),
  product_id TEXT NOT NULL,
  subscription_id TEXT,
  customer_email TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('new','extended')),
  status TEXT NOT NULL CHECK (status IN ('paid','refunded')),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_polar_orders_sub ON polar_orders(subscription_id);
CREATE INDEX idx_polar_orders_customer ON polar_orders(customer_email, product_id);

CREATE TABLE checkout_claims (
  checkout_hash TEXT PRIMARY KEY,            -- HMAC(pepper, checkout id); the id itself is a bearer secret, not stored
  order_id TEXT NOT NULL REFERENCES polar_orders(order_id),
  key_enc BLOB,                              -- nonce || AES-GCM(key); NULL once revealed, expired or refunded
  expires_at INTEGER NOT NULL,
  claimed_at INTEGER
);
