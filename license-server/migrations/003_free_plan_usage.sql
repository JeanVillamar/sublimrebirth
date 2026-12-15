-- Free plan, plan features for quota enforcement, and the daily generation counter.
-- Plans stay data (prices live outside this service); features are read by the signed lease and the quota endpoints.
INSERT INTO plans(code, name, max_devices, features_json) VALUES
  ('free', 'Gratis', 1, '{"custom_models":false,"daily_generations":2,"material_saving":false,"panel":true}')
ON CONFLICT(code) DO NOTHING;

UPDATE plans SET features_json = '{"custom_models":true,"daily_generations":null,"material_saving":true,"panel":true}'
 WHERE code IN ('individual', 'workshop');

-- Counter metadata only: no design, order or player data. One row per client-generated request id.
CREATE TABLE generation_usage (
  id INTEGER PRIMARY KEY,
  license_id INTEGER NOT NULL REFERENCES licenses(id),
  activation_id TEXT NOT NULL,               -- activations.public_id that consumed
  request_id TEXT NOT NULL,
  usage_day TEXT NOT NULL,                   -- YYYY-MM-DD in America/Guayaquil
  action TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('consumed','refunded')),
  created_at INTEGER NOT NULL,
  refunded_at INTEGER,
  UNIQUE (license_id, request_id)
);
CREATE INDEX idx_generation_usage_day ON generation_usage(license_id, usage_day, status);
