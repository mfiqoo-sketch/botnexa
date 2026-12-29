# BotNexa Preview D1 setup

This procedure is for the isolated **preview** database only. Never select `botnexa-db` (production).

## 1. Open the preview database

1. Open the Cloudflare dashboard.
2. Go to **Workers & Pages → D1 SQL Database**.
3. Select **botnexa-preview-db** (database ID: `f63b3fd2-a41a-4ee8-99c8-12478b6c0dc3`).
4. Open its **Console**.

## 2. Create the core tables

Open [schema.sql](schema.sql), copy its complete SQL, and run it in the preview database Console. This creates the businesses, conversations and messages tables if they do not already exist.

## 3. Check existing message-to-business links

Run this query after `schema.sql`:

```sql
SELECT m.id, m.business_id, m.conversation_id
FROM messages m
LEFT JOIN conversations c
  ON c.id = m.conversation_id AND c.business_id = m.business_id
WHERE c.id IS NULL;
```

Continue only if the query returns **zero rows**. If it returns any rows, stop and investigate; do not apply the tenant-integrity migration yet.

## 4. Apply the remaining three migrations in order

Run each complete SQL file in the preview database Console. Wait for success before moving to the next file.

1. [business-profile-migration.sql](business-profile-migration.sql)
2. [tenant-integrity-migration.sql](tenant-integrity-migration.sql)
3. [site-settings-migration.sql](site-settings-migration.sql)

These add business-specific profile data, three tenant-isolation triggers, and the `site_settings` table used by the Worker’s global settings routes.

Do not apply `account-foundation-migration.sql`, `business-operations-migration.sql`, or `ai-studio-migration.sql` as part of this preview baseline. Those cloud features have separate account-ownership and release prerequisites; workspace records remain local-first until their complete authenticated APIs are released.

## 5. Verify the preview schema

Run:

```sql
SELECT name, type
FROM sqlite_master
WHERE type IN ('table', 'trigger')
  AND name NOT LIKE 'sqlite_%'
ORDER BY type, name;
```

Confirm that the core tables, `business_profiles`, `site_settings`, and three tenant-integrity triggers are listed.

## Safety exclusions

- Never select the production database for these steps.
- Do **not** run `account-foundation-migration.sql`; customer registration and account authentication are not part of this setup.
- The optional [guarded setup script](scripts/apply-preview-schema.sh) also pauses for a manual `CLEAN` confirmation after displaying the preflight query. Type it only when the query returned zero rows.
- This guide does not deploy the Worker or alter Cloudflare secrets.
- After setup, test preview admin login and AI chat before considering any production release.

## Backup retention requirement for the guarded script

The optional script requires `BOTNEXA_PREVIEW_BACKUP_DIR` to point to an operator-selected approved durable backup directory before it exports anything. The directory must be an absolute path outside temporary storage; the script sets its directory permissions to owner-only (`700`), exports the database there, and locally verifies SQLite integrity before offering the migration confirmation. The script cannot independently prove that the storage is encrypted, backed up, or durable: the operator must select an approved secure destination. Do not use an ephemeral CI runner or temporary filesystem. If no approved secure backup destination is available, stop before export and do not apply migrations.

The script intentionally applies only the four baseline migrations listed above. It must not be extended to include account, AI Studio, business-operations, or workspace-sync migrations as part of this procedure. Those require a separately reviewed ownership manifest, account release readiness, dedicated migration plan, rollback evidence, and explicit approval.

