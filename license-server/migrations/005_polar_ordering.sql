-- Polar does not guarantee event order. Keep the source creation time of each order so an older paid order never
-- overwrites a newer plan, and remember refunds / subscription revocations that arrive before their order is fulfilled.
ALTER TABLE polar_orders ADD COLUMN source_ts INTEGER;  -- Polar's order created_at (NULL when absent)

CREATE TABLE polar_reversals (
  kind TEXT NOT NULL CHECK (kind IN ('order','subscription')),
  ref_id TEXT NOT NULL,                      -- Polar order id (refund) or subscription id (revocation)
  received_at INTEGER NOT NULL,
  PRIMARY KEY (kind, ref_id)
);
