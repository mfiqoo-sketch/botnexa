PRAGMA foreign_keys = ON;

-- PREPARATION ONLY: do not apply to production until separately reviewed,
-- backed up, and explicitly approved. The current admin authentication is a
-- single Super Admin session, not a multi-agent identity system.

CREATE TABLE IF NOT EXISTS conversation_control (
  conversation_id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT 'assistant'
    CHECK (owner IN ('assistant', 'human', 'system')),
  assigned_agent_id TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  handoff_reason TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_conversation_control_business_owner
  ON conversation_control(business_id, owner, updated_at);

CREATE TABLE IF NOT EXISTS conversation_control_events (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('admin', 'agent', 'assistant', 'system')),
  actor_id TEXT,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('handoff_requested', 'taken_over', 'resumed', 'assigned', 'unassigned', 'resolved', 'reopened')
  ),
  previous_owner TEXT CHECK (previous_owner IS NULL OR previous_owner IN ('assistant', 'human', 'system')),
  new_owner TEXT CHECK (new_owner IS NULL OR new_owner IN ('assistant', 'human', 'system')),
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_conversation_control_events_business_conversation
  ON conversation_control_events(business_id, conversation_id, created_at);
