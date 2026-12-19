-- Run this once in the existing BotNexa D1 database.
-- Stores business-specific knowledge separately from the core business record.
CREATE TABLE IF NOT EXISTS business_profiles (
  business_id TEXT PRIMARY KEY,
  description TEXT NOT NULL DEFAULT '',
  services TEXT NOT NULL DEFAULT '',
  pricing TEXT NOT NULL DEFAULT '',
  faq TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);
