#!/usr/bin/env bash
set -euo pipefail

# Apply only the core BotNexa schema to the isolated preview database.
# This script deliberately never targets the production database and does not
# apply account-foundation-migration.sql.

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

for migration in \
  "schema.sql" \
  "business-profile-migration.sql" \
  "tenant-integrity-migration.sql"
do
  echo "Applying ${migration} to ${DATABASE}..."
  npx wrangler d1 execute "${DATABASE}" --remote --file="${ROOT_DIR}/${migration}"
done

echo "Preview database core schema migrations completed."
