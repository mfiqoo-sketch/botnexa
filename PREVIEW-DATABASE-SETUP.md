# BotNexa Preview D1 setup

This procedure is for the isolated **Preview** database only. It is not a production procedure. Never select or target `botnexa-db` (production).

## Mandatory safety rule

Use the guarded script `scripts/apply-preview-schema.sh` as the only approved setup path. **Do not manually paste or run migration SQL in the Cloudflare dashboard Console.** Manual SQL bypasses the script's exact database-identity checks, backup integrity check, schema preflight, and two confirmation gates.

No Preview database export or migration is performed by CI. A successful test run only verifies the script and its safeguards.

## Before starting

The operator must have:

- An authorized Cloudflare account and Wrangler CLI login for the BotNexa Preview account.
- A verified, approved, durable backup destination that is not temporary storage or an ephemeral CI runner.
- A backup destination whose encryption, access controls, retention and recoverability have been independently confirmed by the operator. The script cannot verify these properties.
- A local checkout of the exact reviewed project branch and its dependencies.

If any prerequisite is missing, stop. Do not export or migrate the database.

## Guarded setup procedure

1. Confirm the target is the isolated Preview D1:
   - Name: `botnexa-preview-db`
   - Database ID: `f63b3fd2-a41a-4ee8-99c8-12478b6c0dc3`
   - Worker: `botnexa-api-preview`
2. Set `BOTNEXA_PREVIEW_BACKUP_DIR` to the approved absolute backup directory. Do not use `/tmp`, a CI runner filesystem, or any ephemeral location.
3. Run `scripts/apply-preview-schema.sh` from the reviewed project checkout.
4. The script verifies the exact Preview Worker and D1 identity before issuing a database command. It requires the operator to type `PREVIEW` before proceeding.
5. The script exports the Preview database to the selected backup directory, verifies that the export is non-empty, imports it into a local in-memory SQLite database, and runs `PRAGMA integrity_check`.
6. The script checks the live core schema and message-to-business references. A partial/incompatible schema or any orphan/cross-business message reference stops the procedure.
7. Only after reviewing the successful preflight and verified backup should the operator type `CLEAN` to authorize the additive baseline migrations. Any other response stops without applying migrations.
8. Retain the backup and verify the final schema/tenant-integrity result before any Preview application acceptance testing.

The script is limited to these four baseline migrations, in order:

1. `schema.sql`
2. `business-profile-migration.sql`
3. `tenant-integrity-migration.sql`
4. `site-settings-migration.sql`

It intentionally excludes:

- `account-foundation-migration.sql`
- `account-workspace-sync-migration.sql`
- `business-operations-migration.sql`
- `ai-studio-migration.sql`

Those features require separate account readiness, verified ownership mapping, migration/rollback planning, and explicit approval. Do not add them to this baseline procedure.

## After setup

Only after the guarded setup has completed successfully should the operator perform isolated Preview acceptance checks, including admin sign-in, AI chat, streaming, and tenant-isolation behavior. A successful schema setup is not proof of account registration, email delivery, cloud workspace persistence, or production readiness.

Preview Worker deployment is a separate gated operation. This database guide does not deploy the Worker, change Cloudflare secrets, enable account authentication, send email, merge the PR, or deploy production.

## Stop conditions

Stop immediately and do not apply migrations if:

- The Worker name, D1 name, or D1 ID differs from the exact Preview values above.
- No approved durable backup destination is available.
- Backup export is empty or SQLite integrity verification fails.
- The existing schema is partial or incompatible.
- The orphan/cross-business preflight is non-zero or ambiguous.
- Any command or verification step fails.

Do not attempt to repair, delete, reassign, or migrate customer/business records as part of this procedure. Investigate separately and obtain explicit approval before any ownership or data changes.
