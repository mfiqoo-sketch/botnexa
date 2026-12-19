-- Run after schema.sql and business-profile-migration.sql.
-- Before applying, verify this query returns no rows:
-- SELECT m.id, m.business_id, m.conversation_id
-- FROM messages m
-- LEFT JOIN conversations c
--   ON c.id = m.conversation_id AND c.business_id = m.business_id
-- WHERE c.id IS NULL;
--
-- These triggers prevent a message from being attached to a conversation
-- belonging to a different business, including later updates.

CREATE INDEX IF NOT EXISTS idx_messages_business_conversation
  ON messages(business_id, conversation_id, created_at);

CREATE TRIGGER IF NOT EXISTS messages_business_match_insert
BEFORE INSERT ON messages
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1
  FROM conversations c
  WHERE c.id = NEW.conversation_id
    AND c.business_id = NEW.business_id
)
BEGIN
  SELECT RAISE(ABORT, 'message business_id must match conversation');
END;

CREATE TRIGGER IF NOT EXISTS messages_business_match_update
BEFORE UPDATE OF business_id, conversation_id ON messages
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1
  FROM conversations c
  WHERE c.id = NEW.conversation_id
    AND c.business_id = NEW.business_id
)
BEGIN
  SELECT RAISE(ABORT, 'message business_id must match conversation');
END;

CREATE TRIGGER IF NOT EXISTS conversation_business_match_update
BEFORE UPDATE OF id, business_id ON conversations
FOR EACH ROW
WHEN EXISTS (
  SELECT 1
  FROM messages m
  WHERE m.conversation_id = OLD.id
    AND m.business_id != NEW.business_id
)
BEGIN
  SELECT RAISE(ABORT, 'conversation business_id must match existing messages');
END;
