#!/usr/bin/env bash
set -euo pipefail

# Safe, explicitly-confirmed schema setup for the isolated BotNexa Preview D1.
# This script never targets production and never deletes or rewrites records.

readonly DATABASE="botnexa-preview-db"
readonly EXPECTED_DATABASE_ID="f63b3fd2-a41a-4ee8-99c8-12478b6c0dc3"
readonly ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly WRANGLER_CONFIG="${ROOT_DIR}/wrangler.preview.jsonc"

if ! command -v npx >/dev/null 2>&1 || ! command -v python3 >/dev/null 2>&1; then
  echo "Error: Node.js/npm (npx) and Python 3 are required." >&2
  exit 1
fi

# Refuse to proceed unless the preview config names the exact isolated database.
node - "${WRANGLER_CONFIG}" "${EXPECTED_DATABASE_ID}" <<'NODE'
const fs = require("node:fs");
const config = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const expectedId = process.argv[3];
const binding = (config.d1_databases || []).find(item => item.binding === "BOTNEXA_DB");
if (config.name !== "botnexa-api-preview" ||
    !binding ||
    binding.database_name !== "botnexa-preview-db" ||
    binding.database_id !== expectedId) {
  throw new Error("Preview Worker/database identity mismatch. No database command was run.");
}
console.log("PASS: exact Preview Worker and D1 database ID verified.");
NODE

echo "Target: ${DATABASE} (${EXPECTED_DATABASE_ID})"
echo "This procedure requires a verified backup in an operator-selected durable destination before any schema changes."
read -r -p "Type PREVIEW to continue: " confirmation
if [[ "${confirmation}" != "PREVIEW" ]]; then
  echo "Cancelled; no database changes were made."
  exit 1
fi

# Require an operator-selected durable backup destination. Never silently use
# an ephemeral temp directory or CI runner filesystem.
if [[ -z "${BOTNEXA_PREVIEW_BACKUP_DIR:-}" || "${BOTNEXA_PREVIEW_BACKUP_DIR}" != /* ]]; then
  echo "Error: set BOTNEXA_PREVIEW_BACKUP_DIR to an approved absolute secure backup directory." >&2
  echo "No database export or schema change was run."
  exit 1
fi
mkdir -p -- "${BOTNEXA_PREVIEW_BACKUP_DIR}"
backup_dir="$(cd "${BOTNEXA_PREVIEW_BACKUP_DIR}" && pwd -P)"
temp_root="$(cd "${TMPDIR:-/tmp}" && pwd -P)"
case "${backup_dir}/" in
  "${temp_root}/"*)
    echo "Error: backup directory resolves inside temporary storage. Choose durable storage." >&2
    exit 1
    ;;
esac
chmod 700 -- "${backup_dir}"
backup_file="${backup_dir}/${DATABASE}-$(date -u +%Y%m%dT%H%M%SZ).sql"
echo "Exporting Preview D1 backup to approved directory: ${backup_file}"
npx wrangler d1 export "${DATABASE}" --config "${WRANGLER_CONFIG}" --remote --output "${backup_file}"
if [[ ! -s "${backup_file}" ]]; then
  echo "FAIL: backup export is missing or empty. No schema changes were made." >&2
  exit 1
fi

python3 - "${backup_file}" <<'PY'
import sqlite3
import sys
from pathlib import Path

backup = Path(sys.argv[1])
db = sqlite3.connect(":memory:")
try:
    db.executescript(backup.read_text(encoding="utf-8"))
    result = db.execute("PRAGMA integrity_check").fetchone()
    if not result or result[0] != "ok":
        raise SystemExit("FAIL: exported backup did not pass SQLite integrity_check.")
    print("PASS: exported backup imported locally and SQLite integrity_check = ok.")
finally:
    db.close()
PY

# Inspect the live schema before any migration. Verify both table presence and
# required columns; table names alone are not sufficient evidence of compatibility.
schema_output="$(npx wrangler d1 execute "${DATABASE}" --config "${WRANGLER_CONFIG}" --remote --json --command="
SELECT 'businesses' AS table_name, name AS column_name
FROM pragma_table_info('businesses')
UNION ALL
SELECT 'conversations' AS table_name, name AS column_name
FROM pragma_table_info('conversations')
UNION ALL
SELECT 'messages' AS table_name, name AS column_name
FROM pragma_table_info('messages');
")"

node - "${schema_output}" <<'NODE'
const payload = JSON.parse(process.argv[2]);
const rows = [];
function visit(value) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) return value.forEach(visit);
  if (Array.isArray(value.results)) rows.push(...value.results);
  for (const [key, child] of Object.entries(value)) if (key !== "results") visit(child);
}
visit(payload);
const required = {
  businesses: ["id", "name", "status", "created_at"],
  conversations: ["id", "business_id", "status", "created_at"],
  messages: ["id", "business_id", "conversation_id", "role", "content", "created_at"]
};
const columns = new Map(Object.keys(required).map(name => [name, new Set()]));
for (const row of rows) {
  if (columns.has(row?.table_name) && typeof row.column_name === "string") {
    columns.get(row.table_name).add(row.column_name);
  }
}
const present = [...columns].filter(([, names]) => names.size > 0).map(([name]) => name);
if (present.length !== 0 && present.length !== Object.keys(required).length) {
  throw new Error("Partial core schema detected (" + present.join(", ") + "). No migrations were applied; manual review required.");
}
if (present.length) {
  for (const [table, expected] of Object.entries(required)) {
    const actual = columns.get(table);
    const missing = expected.filter(name => !actual.has(name));
    if (missing.length) {
      throw new Error("Incompatible core schema: " + table + " is missing required columns (" + missing.join(", ") + "). No migrations were applied.");
    }
  }
  console.log("PASS: all core tables contain their required columns.");
} else {
  console.log("No core tables exist; clean initial schema confirmed.");
}
NODE

# Existing data must pass a strict cross-business/orphan check before any writes.
core_count="$(node - "${schema_output}" <<'NODE'
const payload = JSON.parse(process.argv[2]);
const names = new Set();
function visit(value) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) return value.forEach(visit);
  if (Array.isArray(value.results)) {
    for (const row of value.results) if (row?.table_name) names.add(row.table_name);
  }
  for (const [key, child] of Object.entries(value)) if (key !== "results") visit(child);
}
visit(payload);
process.stdout.write(String(names.size));
NODE
)"
if [[ "${core_count}" == "3" ]]; then
  orphan_output="$(npx wrangler d1 execute "${DATABASE}" --config "${WRANGLER_CONFIG}" --remote --json --command="
SELECT COUNT(*) AS orphan_count
FROM messages m
LEFT JOIN conversations c
  ON c.id = m.conversation_id AND c.business_id = m.business_id
WHERE c.id IS NULL;
")"
  node - "${orphan_output}" <<'NODE'
const payload = JSON.parse(process.argv[2]);
const rows = [];
function visit(value) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) return value.forEach(visit);
  if (Array.isArray(value.results)) rows.push(...value.results.filter(row => row && Object.hasOwn(row, "orphan_count")));
  for (const [key, child] of Object.entries(value)) if (key !== "results") visit(child);
}
visit(payload);
if (rows.length !== 1 || Number(rows[0].orphan_count) !== 0) {
  throw new Error("Orphan/cross-business records are present or the result is ambiguous. No schema changes were made.");
}
console.log("PASS: existing messages have zero orphan/cross-business references.");
NODE
fi

echo "Backup verified. Preflight passed. Backup retained at: ${backup_file}"
read -r -p "Type CLEAN to authorize additive Preview schema setup: " clean_confirmation
if [[ "${clean_confirmation}" != "CLEAN" ]]; then
  echo "Stopped. No schema migrations were applied. Backup retained at: ${backup_file}"
  exit 1
fi

for migration in \
  "schema.sql" \
  "business-profile-migration.sql" \
  "tenant-integrity-migration.sql" \
  "site-settings-migration.sql"
do
  echo "Applying additive migration: ${migration}"
  npx wrangler d1 execute "${DATABASE}" --config "${WRANGLER_CONFIG}" --remote --file="${ROOT_DIR}/${migration}"
done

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
  ELSE 'FAIL: required preview tables or triggers are missing'
END AS verification;
")"
printf '%s\n' "${verification_output}"
if ! grep -Fq "PASS: preview baseline schema is complete" <<< "${verification_output}"; then
  echo "FAIL: Preview schema verification did not return PASS. Backup retained at: ${backup_file}" >&2
  exit 1
fi

echo "PASS: Preview schema setup and tenant-integrity verification complete."
echo "Backup retained at: ${backup_file}"
