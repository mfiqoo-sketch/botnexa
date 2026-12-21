# BotNexa production D1 migration runbook

Status: preparation only. This document does not execute a migration, create a backup, change Cloudflare resources, or enable account routes.

## Verified deployment boundary

- Production Worker: `botnexa-api.mfiqoo.workers.dev`.
- Production D1 binding: `BOTNEXA_DB`; the Worker source also supports the live `DB` alias.
- Wrangler configuration names the production database `botnexa-db` and keeps `botnexa-preview-db` separate.
- The latest Worker deployment smoke test confirmed the existing D1 health endpoint reports `online` and `connected`.
- Account foundation and business-operations SQL are preparation-only. CI validates them against a temporary SQLite database; that is not evidence that the production D1 schema contains those tables.
- The public `/admin` login remains the existing production sign-in. Do not change its ownership or credentials as part of these migrations.

## Hard stop conditions

Do not apply either migration to production until every item below is satisfied:

1. The project owner explicitly approves the exact production migration window and target database.
2. The current Cloudflare D1 database ID and name are checked in the Cloudflare dashboard and match the production binding in `wrangler.jsonc`. Never infer the target from a database name alone.
3. A fresh production D1 export/backup has been created using the current Cloudflare-supported backup/export workflow, downloaded outside the repository, and its file integrity has been checked. Record the timestamp and database ID.
4. The current production schema has been inspected and compared with `schema.sql`, `business-profile-migration.sql`, `tenant-integrity-migration.sql`, and `site-settings-migration.sql`; record which migrations are already present so they are not blindly replayed.
5. The exact candidate SQL has passed the repository's SQLite schema/tenant tests and has been exercised against the separate preview database first.
6. Account registration, login, verification, recovery, trusted-IP throttling, and email delivery have passed their release tests. Brevo is only a candidate; no sender or verified sending domain is configured today.
7. The required Worker secrets have been configured directly in Cloudflare and verified without exposing their values: `ACCOUNT_RATE_LIMIT_SECRET` and the selected email provider key. Never put either secret in GitHub source, workflow logs, or browser code.
8. A rollback operator and recovery window are agreed. The rollback is a code/configuration rollback that disables the new routes; do not drop newly created tables as an automatic rollback.

## Required migration order

After the hard stops are cleared, use this order and verify each stage before proceeding:

1. Confirm the existing base schema and prior production migrations.
2. Apply `account-foundation-migration.sql` first. It creates users, memberships, account sessions, one-time tokens, and rate-limit buckets. It does not create users or assign ownership to existing businesses.
3. Verify account tables, indexes, foreign keys, constraints, and `PRAGMA foreign_key_check` against the production D1 database.
4. Apply `ai-studio-migration.sql` only after account ownership and membership are ready and the AI Studio release has separately passed review.
5. Apply `business-operations-migration.sql` only after the account foundation and verified business memberships exist. This migration creates cloud tables for services, customers, orders, inventory, finance, and projects.
6. Verify all expected tables and indexes, run `PRAGMA foreign_key_check`, and confirm existing business/profile/chat row counts have not changed.
7. Only then deploy the matching Worker APIs and connect the workspace UI. Keep local-only modules clearly marked until their cloud APIs are fully released.

## Verification queries

Run read-only checks against the explicitly verified target after each migration:

```sql
SELECT name, type FROM sqlite_master
WHERE type IN ('table', 'index')
ORDER BY type, name;

PRAGMA foreign_key_check;

SELECT COUNT(*) AS users_count FROM users;
SELECT COUNT(*) AS memberships_count FROM business_memberships;
SELECT COUNT(*) AS services_count FROM business_services;
```

The three count queries are valid only after their corresponding tables have been created. Before migration, do not run queries that assume these tables exist.

## Rollback and recovery

- If a migration fails, stop. Do not run the next migration and do not delete tables manually.
- Preserve the failed command output and current schema listing for diagnosis.
- If new account or cloud routes have been deployed, roll the Worker back to the last known-good deployment or deploy a reviewed build with those routes disabled.
- Because these migrations are additive and may later contain real user data, dropping tables is not a safe general rollback. Restore from the verified backup only under an explicit recovery decision after assessing writes made since the backup.
- Re-run schema inspection and foreign-key checks before reopening affected routes.

## Source audit findings (2026-12-21)

The Worker source was reviewed before enabling the account migration:

- Worker source and deployment include account-facing routes for session inspection (/account/me), membership listing (/account/businesses), logout, business profile, Services, and AI Studio. Every `/account/*` route is protected by `ACCOUNT_AUTH_ENABLED === "true"`; the flag is absent by default, so production requests return 503 before D1 access. This guard is covered by route tests.
- Public account registration, login, email-verification, and password-reset HTTP routes are not present in worker.js. The account-security.js file contains reusable password/session/one-time-token helpers, but helpers alone do not provide a working registration or recovery flow.
- `account-security.js` now contains a dedicated HMAC-pseudonymized, atomic D1 account rate-limit helper, a fail-closed wrapper, trusted Cloudflare client-IP parsing, and bounded cleanup. Its unit tests cover capped attempts, invalid inputs, D1 failures, malformed rows, IP parsing, and secret-specific pseudonyms. The matching `account_rate_limits` table is present in `account-foundation-migration.sql`. It now also supports applying the same limit to multiple independent subjects (for example, normalized email and trusted client IP), rejects duplicate subjects, and has dedicated tests for both-subject enforcement and fail-closed behavior.
- The Worker account route section does not yet call the account rate-limit helper. Public registration/login/verification/recovery routes do not exist. The chat rate limiter is separate and does not protect account lifecycle endpoints.
- `ACCOUNT_RATE_LIMIT_SECRET` is not yet wired into account routes and has not been verified in production. The primitive is implemented and tested, but account lifecycle endpoints are not production-ready.
- The existing membership/session routes depend on the account foundation tables. They must remain unavailable to ordinary users until the migration, account lifecycle endpoints, rate limits, and verified ownership onboarding are complete.

These are release blockers, not merely configuration tasks. Do not represent account registration/login, email verification, password recovery, or cloud Services as operational until the missing HTTP flows and controls are implemented, tested, deployed, and verified end-to-end.

## Current blockers

- No custom sending domain or verified email sender is configured.
- No account email provider is activated.
- `ACCOUNT_RATE_LIMIT_SECRET` is not confirmed as configured in the production Worker.
- No production D1 backup has been created or verified in this workflow.
- No account foundation or business-operations production migration has been applied.
- Services UI still uses browser-local storage; the Services cloud API must not be treated as production-ready until the account schema and authenticated ownership path are live.

## Safety rule

Never claim that a migration, backup, email, account, or cloud workspace is live unless the corresponding production operation and its verification have actually completed.