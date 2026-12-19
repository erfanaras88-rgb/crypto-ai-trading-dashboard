-- NemoDa D1 security schema
-- Apply with: npx wrangler d1 execute nemoda-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  disabled_at INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_key TEXT NOT NULL CHECK (plan_key IN ('short','medium','long','smart','vip')),
  status TEXT NOT NULL CHECK (status IN ('pending','active','expired','cancelled','refunded')),
  starts_at INTEGER,
  expires_at INTEGER,
  provider TEXT,
  provider_payment_id TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subscriptions_user_status_idx ON subscriptions(user_id,status,expires_at);

CREATE TABLE IF NOT EXISTS auth_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bucket TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_attempts_bucket_time_idx ON auth_attempts(bucket,attempted_at);

CREATE TABLE IF NOT EXISTS usage_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_events_user_time_idx ON usage_events(user_id,created_at);

CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  event_type TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_events_time_idx ON audit_events(created_at);


-- Internal closed-loop wallet. Amounts are integer Toman; never store card data.
-- Ledger rows are immutable; corrections must use compensating entries.
CREATE TABLE IF NOT EXISTS wallet_accounts (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance_toman INTEGER NOT NULL DEFAULT 0 CHECK (balance_toman >= 0),
  currency TEXT NOT NULL DEFAULT 'IRR_TOMAN' CHECK (currency = 'IRR_TOMAN'),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('topup','subscription_payment','refund','adjustment')),
  status TEXT NOT NULL CHECK (status IN ('pending','posted','failed','reversed')),
  amount_toman INTEGER NOT NULL CHECK (amount_toman > 0),
  balance_after_toman INTEGER CHECK (balance_after_toman >= 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  provider TEXT,
  provider_reference TEXT UNIQUE,
  related_subscription_id TEXT REFERENCES subscriptions(id),
  description TEXT,
  created_at INTEGER NOT NULL,
  posted_at INTEGER
);
CREATE INDEX IF NOT EXISTS wallet_tx_user_time_idx ON wallet_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wallet_tx_status_time_idx ON wallet_transactions(status, created_at);
CREATE TRIGGER IF NOT EXISTS wallet_transactions_no_update
BEFORE UPDATE ON wallet_transactions
BEGIN SELECT RAISE(ABORT, 'wallet ledger is immutable'); END;
CREATE TRIGGER IF NOT EXISTS wallet_transactions_no_delete
BEFORE DELETE ON wallet_transactions
BEGIN SELECT RAISE(ABORT, 'wallet ledger is immutable'); END;
