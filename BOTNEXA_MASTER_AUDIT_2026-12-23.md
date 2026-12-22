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

## Verification boundary
No live D1 migration was run as part of this audit. No account flag was enabled. No email provider, paid domain, billing provider or external outreach was activated. No physical-device visual test was performed.
