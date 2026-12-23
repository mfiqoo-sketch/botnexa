# BotNexa — A-to-Z Audit Snapshot

Audit date: 2026-12-23
Repository: mfiqoo-sketch/botnexa
Default branch: main

## Scope checked
- Current repository tree and canonical assistant-name references.
- Worker entry point, route guards, system prompt, chat/public-settings/admin routes and account/tenant route dispatch.
- Frontend workspace and standalone assistant page behavior.
- Core D1 schema and business-profile, tenant-integrity, account, AI Studio and business-operations migration files.
- Account release contract, AI Studio API source and relevant automated tests.
- GitHub Actions validation, Worker deployment, website publishing and Pages deployment results.

This is a repository and release audit snapshot. It is not a claim that every screen was manually exercised on a physical Android device or that the live D1 schema was directly inspected.

## Verified release facts
- REMSY identity migration PR #222 was merged into main.
- Application release merge commit: 470f1440e07de8f518c89231a143d0641fe871c7.
- GitHub Actions validation passed for the application release and the subsequent documentation update.
- Cloudflare Worker deployment succeeded. Smoke tests passed for homepage, workspace HTML, public icon, /api/health with D1 connected, public settings JSON, and chat invalid-input preflight.
- Website publishing and GitHub Pages deployment succeeded for the application release and subsequent documentation update.
- Documentation-only commit: 966868a104bf15f01335ce8d00589f27a0f7b01a. Worker source did not change in that documentation-only commit.
- Retired assistant asset filenames were removed from the repository tree. Regression tests deliberately mention old spellings only to detect accidental reintroduction.

## Important current-state findings

### 1. Workspace is still a preview/local workspace
workspace.html labels AI Studio and several business records as local drafts. Profile, assistant drafts, business records and backup/import features use browser localStorage. They are not cloud-synced across devices.

### 2. Account release is still gated
The Worker returns 503 for account routes unless ACCOUNT_AUTH_ENABLED equals true. Wrangler does not declare this flag. The account foundation migration is preparation-only, and the account release contract says public registration/login/verification/recovery are not ready. The actual live Cloudflare variable value was not directly inspected, so the live flag state is not claimed as verified.

### 3. AI Studio cloud APIs are not a live clone service yet
Source code exists for tenant-scoped AI Studio draft CRUD, but it depends on account membership authorization and the ai_clones/ai_knowledge_sources schema. The migration is preparation-only, and the account route gate blocks normal production use unless deliberately enabled. There is no verified publish lifecycle or production website widget loader.

### 4. Business operations are mostly schema/UI preparation
business-operations-migration.sql defines draft tables for customers, services, inventory, orders, order items, finance entries and projects. The migration explicitly says preparation-only. A tenant-scoped Services API exists in Worker source and tests, but it is behind the account gate. No production CRUD API was found for customers, inventory, orders, finance or projects.

### 5. Core chat exists, but full customer journey needs live verification
The Worker has /api/chat, OpenRouter integration, business profile context, public settings, and admin conversation routes. CI and smoke tests prove route validation and D1 health, not a complete real visitor conversation, correct tenant-specific answers, handoff or sales conversion.

### 6. Premium capability catalogue is a plan, not a delivery claim
Multi-source RAG, agent evaluations/playground, publish/version/rollback, human handoff, workflow actions, lead pipeline, billing, cost analytics and additional voice channels remain unverified or not implemented. The system prompt describes intended behavior but does not itself create those integrations.

### 7. Production D1 inventory is still a gap
The live Worker health check confirms D1 connectivity. Automated SQLite tests validate schema/migration behavior. The actual production D1 table inventory and whether each optional migration has been applied were not directly inspected. Do not apply any migration based only on this audit.

## Next implementation order
1. Finish the foundational release review: account ownership model, same-site authentication approach, production schema inventory, rate-limit design, email/domain cost and rollback plan.
2. Decide whether initial client provisioning should remain admin-controlled until safe self-service onboarding is ready.
3. Activate a secure tenant-owned AI Studio path only after the account gate and schema are deliberately released.
4. Implement and verify cloud knowledge sources and grounded retrieval before building the public widget.
5. Add business operations APIs in small, separately tested phases.
6. Add sales, billing, analytics and advanced channels only after their underlying data/security/cost controls exist.
7. Complete physical Android Chrome acceptance before marking mobile UX green.


## Foundation and tenant-security review — continuation

Additional static review performed against the current `main` tree on 2026-12-23:

- The account API dispatch checks `ACCOUNT_AUTH_ENABLED === "true"` before account routes. The release remains intentionally gated; the live Cloudflare variable value is still not directly observable through the available repository connection.
- AI Studio cloud CRUD calls `authorizeAccountBusiness` and scopes clone/source queries and writes by the exact business ID. Business Services and account Profile routes also authorize the exact user/business membership and use role-specific read/write permissions.
- The tenant-integrity migration defines database triggers that reject cross-business message inserts, message reassignment, and conversation reassignment. GitHub CI already executes these checks against an in-memory SQLite database. This proves migration behavior in CI, not that the migration is applied to production D1.
- Production and preview D1 IDs and rate-limit namespaces are checked for separation in CI. Production D1 table inventory and applied optional migrations remain unverified.
- **Admin login throttling is implemented, merged, tested, and deployed:** a dedicated Worker-native `BOTNEXA_ADMIN_LOGIN_LIMITER` is configured separately for production and preview at 5 attempts per 60 seconds. The login path fails closed if the binding or Cloudflare client IP is unavailable, returns HTTP 429 with `Retry-After: 60` when limited, and does not reuse the public chat limiter. Regression tests cover denied attempts, missing binding, missing IP, and limiter failure. PR #223 was merged as commit `d4e6ddd68ab9699b105413ce6c3acb33f465f907`; GitHub validation passed and the Cloudflare Worker deployment plus its live homepage/workspace/icon/D1 health/public-settings/chat-preflight smoke checks all passed.
- **Admin session cookie and token hardening is implemented, tested, merged and deployed:** PR #225 (merge commit `f365b68a603f352b3e13989625c611526ff99e39`) adds an issued-at timestamp, rejects missing/future issue times and non-eight-hour token lifetimes, bounds and validates token encoding, and sets the Admin cookie and logout-clearing cookie to `Secure; HttpOnly; SameSite=Strict; Path=/` with the existing eight-hour login lifetime. New regression tests cover cookie flags, missing/future `iat`, and extended lifetimes. GitHub validation passed; Cloudflare Worker deployment and its live Worker/D1 smoke tests passed. Admin sessions remain stateless HMAC cookies, so there is still no immediate server-side revocation of a stolen cookie. Real device sign-in was not manually exercised.


- **Admin site-settings origin guard merged and deployed:** PR #226 (merge commit `f9e52800a8b4a6049443aad61fee555eeef674c3`) moves exact same-origin validation ahead of any D1 access/schema setup for settings writes. Regression tests prove missing and foreign Origin requests return 403 with zero database calls. GitHub validation passed, Cloudflare Worker deployment succeeded, and live Worker/D1 smoke checks passed. No schema migration or data change was made.

- **Additional tenant-schema regression coverage merged in PR #224** (commit `18192a9a5143af7b3d2998ebc7e865c2cb264e74`): tests reject real cross-business order-to-customer and order-item-to-inventory references, service creation by a non-member, and duplicate SKU within one business. The complete validation workflow passed. These are CI-only SQLite tests; they do not inspect or modify production D1.

### Safe next actions

1. Keep public account routes gated; do not enable `ACCOUNT_AUTH_ENABLED`.
2. Inspect production D1 table inventory and migration history through an authorized Cloudflare D1 read-only connection before proposing any production migration. No such connection is available in this repository review.
3. Perform an authenticated production rate-limit exercise with a controlled test account/IP when a safe test window is available; automated tests and deployment smoke checks already pass.
4. Consider server-side Admin session revocation only after choosing a compatible low-cost storage model and migration/rollback strategy.
5. Continue with the production D1 inventory and remaining tenant-isolation verification before any optional migration.

## Verification boundary
No live D1 migration was run as part of this audit. No account flag was enabled. No email provider, paid domain, billing provider or external outreach was activated. No physical-device visual test was performed.


- **Admin profile-update Origin guard regression coverage merged:** PR #228 was merged as `d6fa276a42ab4c02a2603a9e86adb6f85770bd28`. Tests cover both missing and foreign Origin headers and assert HTTP 403 before any D1 call. GitHub validation run #51212518017 completed successfully. This was test-only; Worker runtime, schema and secrets were unchanged. The merge triggered new validation, website publishing and Pages deployment workflows; these post-merge workflows were queued at the time of this audit update.

## Admin profile unsupported-method guard — PR #229

- PR #229 merged to main as `85d206c34b74a3aab696fa3c870a3b00ae00cd43`.
- The Worker now explicitly rejects unsupported methods on `/admin/api/profile` with HTTP 405 before invoking the profile handler.
- Regression test sends an authenticated PATCH request and asserts HTTP 405 plus zero D1 `prepare()` calls.
- PR validation run #51213184212 passed.
- Post-merge validation run #51213301082 passed.
- Cloudflare Worker deployment run #51213301086 passed, including the live Worker and D1 smoke-test step.
- Website publishing run #51213301080 passed, including the publish step.
- This change does not alter schema, secrets, account-auth gate, or production data.

## Updated verification boundary
The PR #229 source change is merged, validated, deployed, and covered by the automated live Worker/D1 smoke-test workflow. The test proves unsupported profile methods are rejected before any D1 access in the regression harness. It does not claim a manual PATCH request was sent against production. Production D1 inventory, optional migration state, Admin session revocation, and physical Android visual acceptance remain unverified.

## Admin logout CSRF regression coverage — PR #230

- PR #230 merged to main as `8929f919103353e37092deed34e642cc21ec5e3b`.
- Added tests for missing Origin and foreign Origin on Admin logout; both must return 403 and must not emit a cookie-clearing header.
- Added a same-origin POST test confirming redirect to `/admin/login` and clearing cookie flags: HttpOnly, Secure, SameSite=Strict, Path=/, Max-Age=0.
- Added a non-POST test confirming HTTP 405.
- PR validation run #51213590387 completed successfully, including the Admin session test step and all subsequent repository validation steps.
- Test-only change: no Worker runtime, schema, secrets, account gate, or production data changes.
- Admin logout's existing CSRF behavior is now regression-tested. This does not add server-side revocation for a copied stateless Admin cookie.

## Admin dashboard HTTP-method guard — PR #231

- PR #231 merged to main as `593e0f8b4c32daee420a3e7314bdeaee3342741a`.
- Both `/admin` and `/admin/` now explicitly accept GET only; other methods return HTTP 405 before session-page rendering.
- Regression test covers POST on `/admin` and PATCH on `/admin/`.
- PR validation run #51213737859 completed successfully.
- Post-merge Worker deployment, website publishing and full validation workflows were triggered for the merge commit and were queued at the time this audit entry was written. Do not mark the runtime change fully deployed until those post-merge workflows and live Worker/D1 smoke tests pass.
- No schema, secrets, account gate, or production data changes.

### PR #231 final release verification addendum

The queued post-merge workflows for PR #231 subsequently completed:
- Full Validation run #997 passed.
- Cloudflare Worker deployment run #96 passed, including the live Worker and D1 smoke-test step.
- The PR #231 website publishing run #531 was cancelled when the newer audit-document commit superseded it; the later audit-document commit's Pages publishing workflow completed separately.
- The dashboard method guard is therefore verified in source, CI and the deployed Worker. No website asset or UI files changed in PR #231.
