import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const script = readFileSync(new URL("../scripts/apply-preview-schema.sh", import.meta.url), "utf8");
const previewConfig = JSON.parse(
  readFileSync(new URL("../wrangler.preview.jsonc", import.meta.url), "utf8"),
);

test("preview schema script is pinned to the isolated Preview Worker and D1", () => {
  assert.match(script, /readonly DATABASE="botnexa-preview-db"/);
  assert.match(script, /readonly EXPECTED_DATABASE_ID="f63b3fd2-a41a-4ee8-99c8-12478b6c0dc3"/);
  assert.equal(previewConfig.name, "botnexa-api-preview");
  const binding = previewConfig.d1_databases.find((item) => item.binding === "BOTNEXA_DB");
  assert.equal(binding?.database_name, "botnexa-preview-db");
  assert.equal(binding?.database_id, "f63b3fd2-a41a-4ee8-99c8-12478b6c0dc3");
});

test("preview schema script applies only the four reviewed baseline migrations", () => {
  const block = script.match(/for migration in \\\n([\\s\\S]*?)\\ndo\\n/);
  assert.ok(block, "migration allowlist must remain explicit");
  const migrations = [...block[1].matchAll(/"([^"]+\\.sql)"/g)].map((match) => match[1]);
  assert.deepEqual(migrations, [
    "schema.sql",
    "business-profile-migration.sql",
    "tenant-integrity-migration.sql",
    "site-settings-migration.sql",
  ]);
  for (const excluded of [
    "account-foundation-migration.sql",
    "account-workspace-sync-migration.sql",
    "business-operations-migration.sql",
    "ai-studio-migration.sql",
  ]) {
    assert.ok(!migrations.includes(excluded), excluded + " must not enter the baseline allowlist");
  }
});

test("preview schema writes remain behind backup validation and two manual confirmations", () => {
  const exportAt = script.indexOf('npx wrangler d1 export');
  const integrityAt = script.indexOf('PRAGMA integrity_check');
  const firstMigrationAt = script.indexOf('Applying additive migration:');
  assert.ok(script.includes('confirmation != "PREVIEW"'));
  assert.ok(script.includes('clean_confirmation != "CLEAN"'));
  assert.ok(exportAt >= 0 && integrityAt > exportAt && firstMigrationAt > integrityAt);
});
