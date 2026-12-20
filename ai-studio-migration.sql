-- BotNexa AI Studio cloud persistence (PREPARATION ONLY).
-- Do not apply to production until account authentication, verified business
-- ownership, backup/rollback, and tenant-isolation release gates are complete.
-- This migration creates no assistants and exposes no API endpoints.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ai_clones (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  website_name TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'archived')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(name) BETWEEN 1 AND 80),
  CHECK (length(website_name) <= 120),
  CHECK (length(website_url) <= 300),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_ai_clones_business_updated
  ON ai_clones(business_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_knowledge_sources (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  clone_id TEXT NOT NULL,
  source_type TEXT NOT NULL
    CHECK (source_type IN ('manual', 'text', 'markdown')),
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(title) <= 160),
  CHECK (length(content) <= 30000),
  UNIQUE (business_id, clone_id, id),
  FOREIGN KEY (business_id, clone_id)
    REFERENCES ai_clones(business_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ai_knowledge_clone_updated
  ON ai_knowledge_sources(business_id, clone_id, updated_at DESC);
