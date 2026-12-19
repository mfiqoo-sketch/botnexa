-- BotNexa account foundation (PREPARATION ONLY).
-- Do not apply to production D1 until the complete account-authentication
-- Worker implementation, email verification/recovery delivery, and rollback
-- plan are reviewed and ready for the same release.
--
-- This migration creates no users, assigns no existing business owner,
-- and does not enable registration or change the current global admin login.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'disabled')),
  email_verified_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(email) BETWEEN 3 AND 320),
  CHECK (length(email_normalized) BETWEEN 3 AND 320),
  CHECK (email_normalized = lower(email_normalized))
);

CREATE TABLE IF NOT EXISTS business_memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff'
    CHECK (role IN ('owner', 'admin', 'staff')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (user_id, business_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_business_memberships_business_role
  ON business_memberships(business_id, role, user_id);

CREATE INDEX IF NOT EXISTS idx_business_memberships_user_created
  ON business_memberships(user_id, created_at);

-- Store only SHA-256 hashes of random, high-entropy session tokens.
-- The raw cookie token must never be stored in D1.
CREATE TABLE IF NOT EXISTS account_sessions (
  token_hash TEXT PRIMARY KEY
    CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  last_seen_at INTEGER,
  CHECK (expires_at > created_at),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_account_sessions_user_expiry
  ON account_sessions(user_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_account_sessions_expiry
  ON account_sessions(expires_at);

-- One-time email-verification and password-reset tokens.
-- Only token hashes are persisted; consumed/expired tokens must be rejected.
CREATE TABLE IF NOT EXISTS account_tokens (
  token_hash TEXT PRIMARY KEY
    CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  user_id TEXT NOT NULL,
  purpose TEXT NOT NULL
    CHECK (purpose IN ('verify_email', 'password_reset')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  CHECK (expires_at > created_at),
  CHECK (consumed_at IS NULL OR consumed_at >= created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_account_tokens_user_purpose
  ON account_tokens(user_id, purpose, expires_at);


-- Application-level rate-limit buckets. Subject identifiers are HMAC-SHA-256
-- pseudonyms (for example, normalized email or client IP), never stored raw.
CREATE TABLE IF NOT EXISTS account_rate_limits (
  scope TEXT NOT NULL
    CHECK (scope IN ('register', 'login', 'verify_email', 'resend_verification', 'password_reset')),
  subject_hash TEXT NOT NULL
    CHECK (length(subject_hash) = 64 AND subject_hash NOT GLOB '*[^0-9a-f]*'),
  window_start INTEGER NOT NULL,
  window_end INTEGER NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (attempt_count >= 0),
  updated_at INTEGER NOT NULL,
  CHECK (window_end > window_start),
  PRIMARY KEY (scope, subject_hash, window_start)
);

CREATE INDEX IF NOT EXISTS idx_account_rate_limits_window_end
  ON account_rate_limits(window_end);
