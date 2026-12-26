#!/usr/bin/env bash
set -euo pipefail

# Apply only the core BotNexa schema to the isolated preview database.
# This script deliberately never targets production or applies account setup.

readonly DATABASE="botnexa-preview-db"
readonly ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if ! command -v npx >/dev/null 2>&1; then
  echo "Error: Node.js/npm (npx) is required." >&2
  exit 1
fi

echo "Target database: ${DATABASE}"
echo "This operation changes the PREVIEW database only."
read -r -p "Type PREVIEW to continue: " confirmation
if [[ "${confirmation}" != "PREVIEW" ]]; then
  echo "Cancelled; no database changes were made."
  exit 1
fi

echo "Applying schema.sql to ${DATABASE}..."
npx wrangler d1 execute "${DATABASE}" --remote --file="${ROOT_DIR}/schema.sql"

echo
echo "Checking for messages linked to another business."
echo "Review the query result below. It must return zero rows."
npx wrangler d1 execute "${DATABASE}" --remote --command="
SELECT m.id, m.business_id, m.conversation_id
FROM messages m
LEFT JOIN conversations c
  ON c.id = m.conversation_id AND c.business_id = m.business_id
WHERE c.id IS NULL;
"

read -r -p "If and only if the query returned zero rows, type CLEAN: " clean_confirmation
if [[ "${clean_confirmation}" != "CLEAN" ]]; then
  echo "Stopped. Profile and tenant-integrity migrations were not applied."
  exit 1
fi

for migration in \
  "business-profile-migration.sql" \
  "tenant-integrity-migration.sql" \
  "site-settings-migration.sql"
do
  echo "Applying ${migration} to ${DATABASE}..."
  npx wrangler d1 execute "${DATABASE}" --remote --file="${ROOT_DIR}/${migration}"
done

echo "Verifying required preview tables and tenant-integrity triggers..."
npx wrangler d1 execute "${DATABASE}" --remote --command="
SELECT CASE
  WHEN (
    SELECT COUNT(*) FROM sqlite_master
    WHERE type = 'table'
      AND name IN ('businesses', 'conversations', 'messages', 'business_profiles', 'site_settings')
  ) = 5
  AND (
    SELECT COUNT(*) FROM sqlite_master
    WHERE type = 'trigger'
      AND name IN (
        'messages_business_match_insert',
        'messages_business_match_update',
        'conversation_business_match_update'
      )
  ) = 3
  THEN 'PASS: preview baseline schema is complete'
  ELSE 'FAIL: one or more required preview tables or triggers are missing'
END AS verification;
"

echo "Preview database baseline schema, profile, tenant-integrity, and site-settings migrations applied. Review the verification result above; it must say PASS."
