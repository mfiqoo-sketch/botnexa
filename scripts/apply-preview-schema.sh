#!/usr/bin/env bash
set -euo pipefail

# Apply only the core BotNexa schema to the isolated preview database.
# This script deliberately never targets production or applies account setup.

readonly DATABASE="botnexa-preview-db"
readonly ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly WRANGLER_CONFIG="${ROOT_DIR}/wrangler.preview.jsonc"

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
npx wrangler d1 execute "${DATABASE}" --config "${WRANGLER_CONFIG}" --remote --file="${ROOT_DIR}/schema.sql"

echo
echo "Checking for messages linked to another business."
echo "The script will continue only when the machine-readable result confirms zero orphan rows."
orphan_output="$(mktemp)"
trap 'rm -f "${orphan_output}"' EXIT
npx wrangler d1 execute "${DATABASE}" --config "${WRANGLER_CONFIG}" --remote --json --command="
SELECT COUNT(*) AS orphan_count
FROM messages m
LEFT JOIN conversations c
  ON c.id = m.conversation_id AND c.business_id = m.business_id
WHERE c.id IS NULL;
" > "${orphan_output}"

if ! node - "${orphan_output}" <<'NODE'
const fs = require("node:fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const rows = [];
function visit(value) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) visit(item);
    return;
  }
  if (Array.isArray(value.results)) {
    for (const row of value.results) {
      if (row && Object.prototype.hasOwnProperty.call(row, "orphan_count")) {
        rows.push(row);
      }
    }
  }
  for (const [key, child] of Object.entries(value)) {
    if (key !== "results") visit(child);
  }
}
visit(payload);
if (rows.length !== 1 || !(rows[0].orphan_count === 0 || rows[0].orphan_count === "0")) {
  console.error("FAIL: could not prove the orphan count is exactly zero; stopping safely.");
  process.exit(1);
}
console.log("PASS: orphan_count = 0.");
NODE
then
  echo "Stopped. No profile or tenant-integrity migrations were applied." >&2
  exit 1
fi

read -r -p "Type CLEAN to confirm the zero-orphan preflight and continue: " clean_confirmation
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
  npx wrangler d1 execute "${DATABASE}" --config "${WRANGLER_CONFIG}" --remote --file="${ROOT_DIR}/${migration}"
done

echo "Verifying required preview tables and tenant-integrity triggers..."
verification_output="$(npx wrangler d1 execute "${DATABASE}" --config "${WRANGLER_CONFIG}" --remote --command="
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
")"
printf '%s\n' "${verification_output}"
if ! grep -Fq "PASS: preview baseline schema is complete" <<< "${verification_output}"; then
  echo "Error: preview baseline verification did not return PASS." >&2
  exit 1
fi

echo "PASS: preview database baseline schema, profile, tenant-integrity, and site-settings migrations are complete."
