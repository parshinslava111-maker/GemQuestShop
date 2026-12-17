CREATE TABLE IF NOT EXISTS players (
  player_id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  amount_rub INTEGER NOT NULL,
  status TEXT NOT NULL,
  provider_payment_id TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  delivered_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_orders_player_status ON orders(player_id, status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_provider_payment ON orders(provider_payment_id) WHERE provider_payment_id IS NOT NULL;
