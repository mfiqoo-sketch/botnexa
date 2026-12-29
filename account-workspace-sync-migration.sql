-- BotNexa per-business workspace cloud sync (PREPARATION ONLY).
-- Apply only after reviewing account authentication, email delivery,
-- tenant ownership mapping, backup/rollback and the explicit release approval.
-- No production database is changed by adding this file to the repository.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS business_workspace_state (
  business_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_business_workspace_state_updated
  ON business_workspace_state(updated_at);
