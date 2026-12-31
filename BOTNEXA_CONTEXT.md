# BotNexa — Persistent Project Context

Last updated: 2026-12-23

This file is the durable handoff for future ChatGPT conversations and contributors. Read it before continuing BotNexa work. Keep it updated when important architecture, deployment, security, or project decisions change. Do not put secrets, passwords, API keys, private tokens, or personal account credentials here.

## Project identity and goal

- Product/platform name: **BotNexa**. Use this name consistently.
- **Remsy** is only the customer-facing AI chatbot persona, never the platform/company name.
- BotNexa is a website-based AI chatbot platform for businesses.
- Build gradually and keep costs near zero where practical.
- Long-term direction includes business chatbots, configurable payment-account details, bookkeeping (income/expenses/balances), inventory, customers, suppliers, orders, and contracts.
- The website itself must not claim to hold or transfer money. Real payments require legitimate bank/payment-provider integrations.
- User prefers concise Pakistani Urdu (Urdu script), practical updates, and one simple action at a time when user action is required.
- User uses “OK” to mean continue doing concrete BotNexa work; do not reply with acknowledgement only.
- Project progress is tracked 0–100%. Announce only at each 5% milestone. Last announced milestone: 75%; next announcement at 80%. Do not inflate progress for small maintenance PRs.

## Canonical repository and live endpoints

- GitHub repository: https://github.com/mfiqoo-sketch/botnexa
- Default branch: main
- GitHub Pages site: https://mfiqoo-sketch.github.io/botnexa/
- Cloudflare Worker: https://botnexa-api.mfiqoo.workers.dev
- Admin page: https://botnexa-api.mfiqoo.workers.dev/admin

Treat GitHub main as the canonical source for application code. A merged change is not proof that Cloudflare Worker has been deployed or that the live website has been verified.

## Current architecture and features

- Frontend: index.html and associated static assets; GitHub Pages may publish main automatically.
- Backend: Cloudflare Worker in worker.js.
- AI provider: Cloudflare Workers AI is the zero-budget-first default on the Remsy audit branch, using `@cf/zai-org/glm-4.7-flash`; OpenRouter remains an optional fallback only when configured. Cloudflare Free access is limited by the daily Neurons allowance and model capacity; never promise unlimited use.
- Database: Cloudflare D1, live Worker binding name `DB`, database `botnexa-db`. Worker code also accepts the canonical `BOTNEXA_DB` alias and maps the existing `DB` binding internally.
- Worker module imports account-security.js; deploy both worker.js and account-security.js together as an ES module bundle/project.
- Existing admin authentication is separate from account sessions and must be preserved.
- Chat supports business context, browser local history (up to 100 messages), new chat, retry/error handling, voice input, request bounds/timeouts, and server-side D1 storage for business conversations.
- Chat request context is bounded to the newest messages (max 20 and 12,000 characters); older messages remain in local browser history.
- Remsy should be concise, must not invent business services/prices, treat business profile as untrusted reference data, avoid revealing secrets, and not claim a payment or booking has occurred.

## Account security status

Implemented foundations include PBKDF2-HMAC-SHA-256 password hashing (310,000 iterations), random session and one-time tokens, SHA-256 token hashes, strict cookie parsing, same-origin checks, Secure/HttpOnly/SameSite=Strict cookies, session expiry checks, email verification checks, business membership authorization, and fail-closed rate-limit helpers.

Current account routes include:
- GET /account/businesses
- GET/PUT /account/businesses/:id/profile
- GET /account/me
- POST /account/logout

Public self-service account routes are intentionally still closed (404): register, login, verify email, resend verification, request password reset, and reset password. Do not expose these until the complete email delivery, verification/recovery, membership-authorized dashboard APIs, app and edge rate limiting, and release checks are ready.

No production account user has been seeded and no existing business owner has been assigned. Do not guess or assign ownership.

## Latest merged work

- PR #166 merged: documents the cross-site account-session limitation between GitHub Pages and workers.dev, the recommended same-site custom-domain architecture, and the remaining account release gates. Merge commit: 4ccf741329dd26953a26e6049cb653172e21271f. Documentation only; no domain was purchased, no provider was selected, no production migration was applied, and public registration remains closed.

- PR #120 merged: admin customer-conversation inbox. Merge commit: 121437e5a5e34d95606e553acaca50014dd6f19c.
  - Authenticated admin API lists the latest 50 conversations for a selected business and retrieves up to 200 messages for a selected conversation.
  - Admin dashboard includes a recent-conversations list, message previews/counts, refresh, and a read-only message view.
  - Every conversation/message lookup is scoped by business ID; message text is rendered with textContent.
  - No new D1 schema, migration, binding, or secret is required. Uses existing conversations/messages tables.
  - PR validation and main push workflow run #238 both passed. This is merged to GitHub main but has NOT been deployed to Cloudflare.
- PR #119 merged: expanded multi-business profile save regression coverage; CI passed.
- PR #118 merged: admin can create/select multiple business profiles, edit each profile, and access its dedicated customer chat link. No new schema migration.
- PR #117 merged: corrected public onboarding to explain initial business setup is admin-managed; public self-service registration remains closed.


- PR #112 merged: supports the existing Cloudflare D1 binding name `DB` as well as `BOTNEXA_DB`; regression test covers health with only `DB`. Merge commit: 8def563d6c8d776b96c205da5e90b63e77c153de.
- PR #113 merged: corrected the rate-limit setup guide to use the existing `DB` binding and removed duplicate implementation steps. Merge commit: 0ee9192faef51d43abae82f7db4208f77c0baceb.
- PR #114 merged: clarified that general chat history is saved in the visitor's browser, while business chat may also be stored in BotNexa D1 and processed by AI services. Merge commit: f8fe8668025001cb8beadcaf21d8721a6c4d33a4.

- PR #107 merged: https://github.com/mfiqoo-sketch/botnexa/pull/107
  - Logout now clears the browser session cookie only after D1 session revocation succeeds.
  - If D1 is missing or revocation fails, response is 503 and cookie is preserved so logout can be retried.
  - Added regression tests.
  - Merge commit: c013e1616c493f9c8c08e6b933eda815647b777b
  - The latest corrected PR #107 checks were not verified at merge time; check current GitHub Actions before relying on their status.
- PRs #101–#106 and #89–#104 security groundwork are merged; check GitHub history/workflows for exact details and latest status.
- PR #106 validates that email_verified_at is not in the future during credential login.
- PR #105 tests that session creation rejects future-dated verification timestamps.
- PR #104 validates rate-limit D1 result rows.
- PR #103 adds a fail-closed rate-limit wrapper.
- PR #102 tests that public self-service account endpoints remain closed.
- PR #101 handles IPv4-mapped IPv6 trusted client addresses.
- PR #89 adds preparation-only account_rate_limits schema and HMAC fixed-window limiter helper; not wired to public routes.
- PR #90 adds bounded expired-rate-limit cleanup helper; not scheduled or invoked.
- PR #91 adds trusted Cloudflare client IP helper; not wired to public routes.

## Latest repository audit — 2026-12-20

- Current main commit at audit: `359d110f09ca1aca888a3521daba4a655f1a3e39` (documents that PR #100 is superseded by tests already present on main).
- For this commit, GitHub Actions reported **Validate BotNexa: success**, **Publish BotNexa website: success**, and **Pages build and deployment: success**. This confirms the repository checks and Pages deployment workflow completed; it does not prove that the site was manually opened/tested on a device, and it says nothing about Cloudflare Worker deployment.
- Recent main-branch changes include a refreshed premium BotNexa monogram/app icon, unified app branding, and corrected asset cache URLs. Keep the floating launcher icon distinct from the Remsy portrait used inside the chat unless the owner requests otherwise.
- Voice input currently offers a manual **English** or **Roman Urdu** choice. This is not automatic language detection; Roman Urdu conversion is a basic transliteration and still needs real Android testing. The separate Live Talk/call interface remains disabled on production as requested.
- Open PR #168 proposes a redesigned Live Talk interface and in-call text composer. It is not merged; do not merge or reactivate Live Talk without explicit user approval and device testing.
- Open PR #167 proposes a Cloudflare Workers AI multilingual voice pipeline. It is not merged or deployed; do not enable it without user approval, cost/limit review, privacy review, and real Android testing.
- Open PR #100 is test-only account-auth coverage. Its branch is 190 commits behind current main and GitHub reports it as not mergeable. All 13 test cases from that PR are already present in the current main version of `tests/account-routes.test.mjs` (main has two additional cases), so the PR is effectively superseded; do not force-merge or rebase it just to duplicate tests.
- Direct live website and Worker endpoint verification was not completed during this audit. Do not claim the Cloudflare Worker or D1 state is current based only on GitHub Actions.
- Follow-up check on 2026-12-20: the latest main commit `359d110f09ca1aca888a3521daba4a655f1a3e39` has all three GitHub Actions workflows completed successfully (Validate BotNexa, Publish BotNexa website, and Pages build and deployment). This confirms the GitHub checks and Pages workflow for that commit only; it does not verify the Cloudflare Worker or production D1.
- PR state rechecked on 2026-12-20: #167 remains open and draft (GitHub reports not mergeable); #168 remains open and draft (GitHub reports mergeable). Neither is approved for merge or production activation. PR #100 remains open, stale, and not mergeable; its account-route tests are already present on main.
- Account release review reconfirmed that public registration/login/verification/recovery routes must remain closed: no sending domain or email provider is activated, no account migration is approved/applied, no account rate-limit secret/binding is confirmed active, and no production owner mapping exists.

## Database and deployment safety

Cloudflare configuration previously observed:
- D1 binding `DB` -> `botnexa-db` (confirmed in Cloudflare settings by the project owner). Worker source supports both `DB` and `BOTNEXA_DB` names.
- Worker variables/secrets had been configured; never request or write their values.
- Worker root endpoint returned BotNexa online JSON.
- /api/health previously returned Route not found on a stale deployment. Re-check after a future Worker deploy.
- D1 previously showed 6 tables and low storage use; this does not establish current schema or quota state.

Required D1 tables/migrations:
1. Base schema.sql creates businesses, conversations, messages.
2. business-profile-migration.sql creates business_profiles.
3. tenant-integrity-migration.sql adds message index and tenant-isolation triggers. Run its preflight query first; if it returns any rows, stop and investigate.
4. account-foundation-migration.sql is preparation-only and MUST NOT be applied to production until the complete account-auth release is ready.

Never rerun a SQL migration blindly. Check existing tables first. Never claim a migration was run unless it was actually run and verified.

Consolidated deployment checklist:
- Check whether businesses, conversations, messages, business_profiles already exist.
- Run base schema only if base tables are missing.
- Run business-profile migration only if business_profiles is missing.
- Run tenant-integrity migration only after preflight returns no rows.
- Do not apply account-foundation migration yet.
- Deploy latest Worker as ES module including worker.js and account-security.js together.
- Preserve the existing D1 binding `DB` -> `botnexa-db` and configured secrets (do not reveal or request values).
- Future account release requires a separate ACCOUNT_RATE_LIMIT_SECRET of at least 32 characters; never reuse the OpenRouter key.
- Verify /, /api/health, /admin, admin profile save, customer chat, and privacy notice.
- GitHub Pages, Worker deployment, and D1 migrations are separate operations.
- User wants one consolidated Cloudflare deployment later and does not want to be pressured to configure Cloudflare before saying ready.

## Email provider decision — not yet selected

Research found:
- Brevo free tier: 300 emails/day and transactional email, but sender/domain verification is required and free messages include Brevo branding.
- Resend free tier: 3,000/month, max 100/day, domain verification required.
- Maileroo free tier: 3,000/month; new accounts begin in Test Mode and need domain verification/review.
No provider has been selected or configured. Do not select one without user approval. Never ask the user to paste an API key into chat; the user should add secrets directly in Cloudflare when ready.

## Working rules for future conversations

1. First read this file and inspect current main branch / open PRs / latest Actions when resuming.
2. Continue from actual repository state; do not assume old context is still current.
3. Make small, reviewable, tested changes. Review diffs and CI before merging.
4. Never claim a PR is merged, tests pass, website is live, Worker deployed, or D1 migrated without checking the relevant result.
5. Do not request or expose passwords, API keys, or secret values.
6. Keep the user informed in concise Pakistani Urdu; report concrete changes rather than generic progress.
7. Keep this file updated when important durable project state changes.
8. This file is a project handoff, not a substitute for the complete Git history or source code. The repository remains the source of truth for code.


## UI, identity, and performance polish — 2026-12-21

- Refreshed `icon.svg` with a clean neural-chat mark; the homepage and workspace already reference this shared asset, so both inherit the updated brand icon.
- Unified the customer-facing assistant name to **Remsy** in the homepage FAQ, chat labels, accessibility labels, export transcript labels, voice prompts, and avatar asset references. The Worker system prompt now identifies Remsy and adds clearer guidance for natural, direct, non-repetitive answers.
- Reduced default visual load on mobile: interface motion is off by default (users can turn it on in Appearance settings), and backdrop blur/background blur compositing is disabled on screens up to 760px.
- Fixed the admin-businesses test database mock to support the runtime `CREATE TABLE IF NOT EXISTS business_profiles` statement and assert that initialization is performed. This addresses a validation failure caused by the mock not implementing D1 `.run()`; production business creation behavior is unchanged.
- Latest code commit at this update: `6e5e4103c07a1a0273fa813e1ae5eb0664f76b12`. Validate BotNexa and Publish BotNexa website workflows succeeded for this commit. GitHub Pages build/deployment was still queued at the last check.
- Worker deployment for commit `e2e7a416562722624aa14c412731052797efb686` completed successfully; it includes the Remsy prompt update. The later `6e5e...` commit changes only the static homepage.
- Audit finding for the next implementation phase: `workspace.html` is still a preview shell. Its business profile is saved only to browser localStorage; services/pricing, customers, orders, inventory, and finance are placeholders, not cloud-backed modules. The next priority is a real AI Studio/clone builder and business knowledge folder, followed by a secure third-party embed widget. Do not present placeholder workspace modules as completed features.

## AI Studio first release and deployment verification — 2026-12-21

- Added an **AI Studio** workspace section for creating up to 30 assistant drafts, assigning assistant/business/site names and website URL, and organizing structured business knowledge (description, services/products, pricing, FAQs, contact/hours, AI instructions). Plain-text `.txt` and Markdown `.md` files are supported up to the UI's stated 30 KB limit.
- Important limitation: drafts and knowledge are stored only in browser localStorage under `botnexa-ai-clones-v1`. They are not cloud-synced, are not provisioned as live AI agents, and do not yet generate an active website widget. The UI correctly labels this as local draft mode and warns against entering confidential customer data.
- Website Connection remains an informational next-phase panel. No production widget loader, public widget ID, per-business domain allowlist, or public widget chat endpoint has been implemented.
- Verified latest AI Studio commit `a06746faf6b105d37ef0c021c889bd2b9d26ea9c`: Validate BotNexa run `50675310665` completed successfully and Publish BotNexa website run `50675310576` completed successfully. This confirms CI and Pages publish workflow for this commit, not manual device testing or Cloudflare Worker deployment.
- Current Worker includes account-session and business-membership lookup/profile routes, but public self-service registration/login/verification/recovery remain deliberately closed. Do not expose cloud AI Studio endpoints until there is a safe, usable authenticated owner path and verified business ownership/membership. A browser-local draft must not be silently promoted into a cloud record.
- Next implementation gate: complete/release secure account onboarding (including email sender/domain, verification and recovery, rate limiting, owner mapping, and account schema/migration review) or deliberately design an admin-only controlled provisioning workflow. Then add owner-scoped AI clone and knowledge tables/endpoints with strict tenant isolation. Only after that implement per-business widget IDs, verified allowed domains, public config/chat endpoints, rate limits, and an external `widget.js` loader.
- Latest reviewed Worker file SHA at this audit: `2740c3f5f942e30bbd298f5811ac1440f1a4008b`. Do not infer that this Worker version is deployed from the Pages publish workflow.

## AI Studio cloud schema preparation — 2026-12-21

- Added `ai-studio-migration.sql` as a **preparation-only** migration. It defines business-scoped `ai_clones` and `ai_knowledge_sources` tables.
- Clone creation is constrained by a composite foreign key requiring the creator to have a membership in the same business. Knowledge sources are constrained to the same business and clone, with cascading cleanup and bounded text sizes/types.
- Extended `tests/validate_account_schema.py` to load the draft migration and test cross-business creator rejection, cross-business knowledge attachment rejection, invalid source types, blank clone names, and oversized knowledge content.
- Latest code commit: `6c6960baaeec3869dec67e548cd20cab9fe18819`. At last check, Validate BotNexa, Publish BotNexa website, and Pages build/deployment were queued for this commit; no success claim until they finish.
- This migration is not applied to production D1. No Worker endpoints or live cloud clone provisioning have been added. The current AI Studio remains browser-local draft mode.


## Dashboard and workspace navigation refresh — 2026-12-21

- Refreshed the homepage dashboard navigation: replaced non-functional Analytics/Business Tools/Support destinations with direct links to the existing workspace sections (Overview, AI Studio, Business Profile, Customers, Finance, Settings).
- Replaced placeholder metric tiles and generic preview/early-access cards with a direct eight-module launcher and useful quick links. The module tiles link to the actual workspace sections; they do not imply that unfinished modules are cloud-backed.
- Replaced the decorative Search anything label with a working workspace-module search. It filters the module launcher and supports Ctrl/Cmd+K plus Escape to clear.
- Moved the app-install action next to search. It uses the native install prompt when available and otherwise displays browser-specific Add to Home Screen guidance; it is hidden when already installed.
- Added a Help & Support panel in the workspace linking to the FAQ and authorized admin entry point. Corrected stale assistant-name text and removed repeated early-access-preview filler from the workspace overview.
- Commits: dashboard cleanup e2b0645899a291fe1c69e7227ecf5c362ebce5e7, dashboard controls styling 2d3165f7dd1a50896f43db83c5ae7c3649d98622, workspace overview/support 34ce3502885a7f66e0e268670dfed1839ed6047f.
- Validation and Pages publish workflows for the latest workspace commit were queued at the last check. Do not claim publication or live device verification until they complete. The business modules (customers, orders, inventory, finance) remain informational/placeholder panels until secure account ownership and cloud-backed APIs are implemented.


## AI Studio cloud database foundation — 2026-12-21

- Confirmed that `ai-studio-migration.sql` already exists as PREPARATION ONLY and is included in `tests/validate_account_schema.py`.
- The prepared schema defines `ai_clones` and `ai_knowledge_sources`. Each assistant is tied to a business and creator membership; knowledge sources are tied to the same business and assistant using composite foreign keys. Draft status is the default; supported states are draft, active and archived. Knowledge content is bounded to 30,000 characters.
- Validation includes valid assistant/source inserts, rejection of non-member assistant creation, cross-business knowledge attachment, unsupported source types, oversized content and blank assistant names. Latest validation run `50679637222` completed successfully.
- The migration has NOT been applied to production D1. No cloud CRUD endpoints, authenticated AI Studio sync, live clone provisioning or widget activation are enabled. Do not imply that local drafts have synced to the cloud.
- AI Studio now has local JSON export/import backup controls in both the Worker-hosted workspace and GitHub Pages workspace. Import validates the backup format, merges rather than replacing existing drafts, and enforces the 30-draft limit. The feature remains browser-local.
- Latest related commits: Worker-hosted workspace `8d378a5fc27b62f5242e6b4cfa4328b492ca1003`; GitHub Pages workspace `e9abc65180f234a73e19fbcda1092805573119fb`. For the latter, Validate BotNexa, Publish BotNexa website and Pages build/deployment all completed successfully. Worker deployment for the public static bundle completed successfully on the preceding commit `8d378a5f`; the subsequent Pages-only commit does not change Worker code.

## Business operations data foundation — 2026-12-21

- Added `business-operations-migration.sql` as PREPARATION ONLY. It defines tenant-scoped tables for customers, services, inventory, orders, order items and finance entries.
- Every primary business record is tied to a business and a creator who must be a member of that business. Order/customer and order-item/inventory relationships use composite business-scoped foreign keys to prevent cross-business references.
- Finance uses integer minor currency units (for example, paisa for PKR), with explicit three-letter currency codes; BotNexa does not hold or transfer customer funds.
- Added schema tests in `tests/validate_account_schema.py` for valid records, membership enforcement, cross-tenant customer/order/inventory/finance references, invalid statuses and negative amounts/stock. The validation workflow for the latest test commit is queued/in progress; do not claim it passed until completed.
- This migration has NOT been applied to production D1. No customer or financial data is being stored, and no live CRUD APIs are enabled. Secure account authentication, business ownership, API authorization and rollback review remain prerequisites.

- Follow-up homepage copy cleanup: replaced the generic staged-development CTA with a direct Open Workspace action, and revised feature cards to describe the actual AI assistant, business workspace and customer chat experience rather than vague Smart Tools. Commit: e8fbf4df9ed8d5b53374adef146c8f0a8c1f3973. Latest CI and Pages workflows were queued at documentation time.


## Workspace business tools first functional release — 2026-12-21

- Replaced empty Services, Customers, Orders, Inventory and Finance panels with working local-first forms and registers. Records can be created, edited, deleted, viewed and exported together as a JSON backup. Finance totals calculate income, expenses and net balance in PKR; order status and inventory quantities are tracked.
- Added Projects with create/edit/delete, status and target-date tracking.
- Added File Analysis for local `.txt` and `.md` files (max 2 MB): word/line/character counts, Markdown headings, in-document line search and bounded preview. Files are read in-browser and are not uploaded; PDF parsing and AI summaries are not implemented.
- Connected Overview dashboard counts to local customer, open-order, stock and net-finance records.
- All these records are saved only in the current browser's localStorage. They do not sync across devices and are not protected by account-level access control. Do not use this local mode for confidential customer or financial records. The tenant-scoped SQL schema is prepared and tested but has not been applied to production; authenticated cloud CRUD remains a separate release phase.
- Latest workspace commits: `5951cd77484ed6de7a9fdfc8686b3177545f12e3` (local business record modules), `e92235d296d4a8332a2b85246e184d807ce703b0` (Projects/File Analysis), `e5effd415c9bf292505ec53cd189563f4ebb9bd0` (project storage defaults), `36935892bec09d62abaf3a0c01f7358ed49cf553` (dashboard metrics). CI validation for `e92235d...` passed; validation and Pages publication for `36935892...` were queued at the last check.

- Follow-up homepage navigation: added direct links for Services & Pricing, Orders, Inventory, Projects, File Analysis and Help & Support; added Projects and File Analysis to the searchable module launcher. Commit: `c5810049728df11f3fac09bf91b7817e98e6cdc8`. CI and Pages workflows for this latest commit were queued at the last check.

- Added `AUTH_CLOUD_WORKSPACE_DEPLOYMENT_PLAN.md` after identifying the same-site session-cookie/CORS constraint between `github.io` and `workers.dev`. It specifies the secure custom-domain hosting decision, verified email sender, secret configuration, migration approval, ownership migration and tenant-scoped cloud API release sequence. No domain purchase, DNS change, email provider setup or production migration was performed.

- Follow-up schema alignment: added `business_projects` to `business-operations-migration.sql`, with business membership ownership, status/date checks, and tenant-scoped indexes. Extended `tests/validate_account_schema.py` with valid project creation plus cross-tenant/non-member and invalid-status rejection tests. This remains a preparation-only migration; production D1 was not changed. Commits: `e81b35d140741d9235fea2ada36a7737877f8326` and `fc4fbd8c7861934ed3354cbb6dd3eaa7d7054cbe`.

## Follow-up verification — 2026-12-21

- Commit `f7f0397695cdadfca66f323b2e0832058c544e16` adds three CORS regression tests: exact GitHub Pages origin is allowed for preflight, hostile suffix origins are rejected, unsupported methods/headers are rejected, and credentialed cross-site access is not enabled.
- For this commit, GitHub Actions run `50677542382` (Validate BotNexa) completed successfully; all validation steps passed, including Worker/website JS syntax, account security/session tests, D1 migration and tenant-isolation tests, and guarded preview D1 checks.
- Publish BotNexa website run `50677542386` completed successfully, including build and deploy.
- GitHub Pages build/deployment run `50677541182` completed successfully, including build and deploy.
- This confirms GitHub-hosted validation and Pages publication for the commit. It does not confirm Cloudflare Worker deployment, production D1 migrations, or manual Android/browser UX. The production CORS policy remains limited to the current GitHub Pages origin and does not enable credentialed cross-site account sessions.

## No-purchase same-origin hosting path — 2026-12-21

- Verified current Cloudflare documentation for Workers Static Assets: a Worker can serve a dedicated static asset directory through an `ASSETS` binding while continuing to handle API routes. This enables a no-domain-purchase staging option on the existing `https://botnexa-api.mfiqoo.workers.dev` hostname, with frontend and API sharing one origin and secure SameSite=Strict account cookies.
- Documented the option in `AUTH_CLOUD_WORKSPACE_DEPLOYMENT_PLAN.md` (commit `e4a13883abd2a3334b96f51b47779283f01f917e`). It is a proposal only: no Worker config, static asset bundle, API routing, or public link was changed by this documentation update.
- Keep GitHub Pages as fallback during any future staged migration. Before switching the primary website, implement a dedicated public asset directory, preserve API/admin route precedence, update Worker smoke tests to verify HTML/assets and D1 health, and verify deployment end-to-end.
- Cloudflare recommends a custom domain or Worker route for business-critical production use; the existing workers.dev hostname is suitable only as a no-purchase staging/early-access path, not a final production hosting claim.
- Account registration/login/recovery remain closed; no production account migration, email provider, domain purchase, or business-owner mapping is authorized by this architecture note.

## Worker-hosted website staging — deployed 2026-12-21

- Added a deliberately limited public asset bundle under `public/`: `index.html`, `workspace.html`, `privacy.html`, `manifest.webmanifest`, `service-worker.js`, `piper-urdu.js`, `icon.svg`, and `remsy-avatar.svg`. Private source, SQL migrations, docs, tests, and admin-only files are not included in the asset directory.
- Configured `wrangler.jsonc` Workers Static Assets with `ASSETS` binding and selective `run_worker_first` for `/api/*`, `/admin*`, and `/account/*`. Static public pages are asset-first; API/admin/account routes remain Worker-first.
- Updated both root `index.html` and `public/index.html` to choose the API origin by host: GitHub Pages continues calling the existing Worker API; Worker-hosted site uses same-origin `/api/*` routes. This preserves the old Pages site as a fallback while the new hostname can be tested.
- Worker deployment workflow now smoke-tests homepage, workspace HTML, SVG icon, D1 health, public settings, and chat input validation. It follows Cloudflare's normal HTML asset redirects instead of treating a redirect as a deployment failure.
- Successful Worker deployment on commit `a6aa2f69654ad8535ed20cbfe192e92b3cd857d6`; Worker version `f30bd192-c62b-4ee8-b1bf-d972a835fded`. All six live smoke checks passed. Test URL: `https://botnexa-api.mfiqoo.workers.dev/`; workspace: `https://botnexa-api.mfiqoo.workers.dev/workspace.html`.
- This is a live no-purchase same-origin staging/early-access path. It is not yet declared the permanent production domain. Keep GitHub Pages fallback available until manual Android/browser checks are complete. The current public site still uses local-first workspace data; no account registration, cloud business CRUD, email verification, or tenant migration was enabled.
- No production database migration or domain purchase occurred. Cloudflare recommends custom domains/Worker routes for business-critical production use; workers.dev remains a staging path until the owner chooses a production domain.

## Same-origin admin navigation — verified 2026-12-21

- Updated the Worker-hosted public homepage and workspace so Admin Login links resolve to the active BotNexa origin. On GitHub Pages, links continue to use the Cloudflare Worker origin; on the Worker-hosted staging site, they resolve to the same-origin `/admin` path. This avoids sending a user from the staging website to a different host for the admin session.
- Relevant commits: `6e5bc1d3b0ab9d3366e04dca4b050ea417ac8ea5` (workspace link handling) and `903f7abd054e41351e52011425cb64f6bcbe97b9` (homepage selector correction).
- For latest commit `903f7abd054e41351e52011425cb64f6bcbe97b9`, GitHub Actions completed successfully: Deploy BotNexa API Worker run `50679026552`, Publish BotNexa website run `50679026566`, and Validate BotNexa run `50679026572`. The Worker deploy job's credential checks, Wrangler deployment, and live smoke tests all succeeded.
- This is staging navigation only. It does not activate public account registration, cloud AI Studio endpoints, or production D1 migrations. The AI Studio cloud schema remains preparation-only; current clone drafts remain browser-local.


## Full-screen software UI and mobile chat adjustment — 2026-12-21

- Refined the public homepage and workspace into fixed-viewport software-style shells: desktop sidebar, compact mobile navigation, four primary workspace areas with less-used tools in More, internal panel scrolling, and a persistent bottom status strip. Long forms/registers still scroll inside their own panels; the whole page is not intended to scroll.
- Updated the homepage mobile chat window to read Android/browser visual viewport changes. It now adjusts its top offset and height when the on-screen keyboard opens, rather than relying only on the layout viewport. The message field retains a 16px mobile font size to reduce unwanted browser zoom.
- The keyboard behavior is a code-level improvement, not a claim of physical-device verification. Test on a real Android device after publication, especially opening the chat, focusing the composer, typing, sending, rotating the device, and closing the keyboard.
- Commit `0871739accea83a5533c232475a7810d8eab0165` contains the visual-viewport adjustment. Validate BotNexa run `50683650281` and Publish BotNexa website run `50683650409` completed successfully. GitHub Pages build/deployment run `50683648785` was still queued/in progress at the time this note was written.
- Public entry points remain `https://mfiqoo-sketch.github.io/botnexa/` and the no-purchase Worker-hosted staging path `https://botnexa-api.mfiqoo.workers.dev/`. No production auth, cloud business CRUD, or widget activation was added.

## Follow-up deployment verification — 2026-12-21

- Latest main commit checked: `94784e2dcd9306952b01852f94186f6c9a6b84bb`.
- GitHub Actions run #50683748149 (**Validate BotNexa**) completed successfully.
- GitHub Actions run #50683748138 (**Publish BotNexa website**) completed successfully.
- GitHub Pages build and deployment run #50683746954 completed successfully.
- This confirms CI and Pages workflow completion for the current main commit. It does not constitute a manual Android/desktop interaction test, verify the on-screen keyboard behavior on a physical device, or independently confirm live Worker/D1 behavior.
- The earlier Pages run #50683648785 was cancelled after a newer commit triggered the replacement run; the replacement run #50683746954 succeeded.


## 2026-12-21 interface redesign
- workspace.html redesigned as a single Android-style application launcher using graphite black, silver surfaces and restrained RGB ambient accents. Blue/navy-heavy styling is overridden by the new final design layer.
- The duplicate four-item sidebar navigation and Overview quick-access cards were removed. The workspace sidebar now has only the App Launcher entry; all 11 tools appear once in the central launcher grid with purpose-specific inline SVG icons. A single “All apps” control returns from any module to the launcher.
- Launcher modules: AI Studio, Business profile, Services & pricing, Customers, Orders, Inventory, Finance, Projects, File analysis, Settings, and Help & support. Existing module IDs and local data behaviors are preserved.
- index.html home screen no longer repeats four main module links in both the sidebar and front grid. It now provides one App Launcher entry point and shares the graphite/silver dark theme.
- remsy-avatar.svg replaced the previous embedded raster portrait with a lightweight original SVG illustration for Remsy, matching the silver/dark assistant UI. No external image service or third-party image dependency is required.
- Current commits: workspace launcher 200cf524c9c7e95b5732e868cd13d6039a831376; home layout/theme 718f80033809ebbd1128ddd0205ac25a620a5599; assistant avatar 19103a5c18e5dd11610b297f54c923a7c43659a5.
- Automated validation and website publishing workflows were triggered by these commits. Do not call the redesign deployed until the latest Pages build/publish workflow succeeds. Mobile/desktop visual QA on real devices is still required.

- Follow-up UI polish: Remsy's floating launcher and chat header now use the same graphite/silver avatar treatment with restrained RGB edge accents; the hidden voice-input default remains Urdu (ur-PK). Latest index.html commit: c18328e06469149c9989d048e8c709988a02a61a.

- Remsy's first-open greeting and unsupported-voice-language fallback are now in Pakistani Urdu; voice input remains configured for Urdu by default. Latest frontend commit: 9bc7a14b029974192b4fa781056265dcef12fa7a.


## Current verified release and A-to-Z audit handoff — 2026-12-23

- Canonical assistant name: Remsy (R-E-M-S-Y). Use this exact spelling across code, UI, voice labels, assets and documentation. Previous assistant names/assets have been removed from runtime files and repository asset paths; regression tests intentionally retain negative-match strings to catch old names.
- Remsy migration PR #222 merged. Application merge commit: 470f1440e07de8f518c89231a143d0641fe871c7. Cloudflare Worker deployment and its homepage/workspace/icon/D1-health/public-settings/chat-preflight smoke tests passed. Website publishing and GitHub Pages deployment passed.
- Documentation/audit commit: 966868a104bf15f01335ce8d00589f27a0f7b01a. Validation, website publishing and Pages deployment passed for this documentation update.
- Current A-to-Z audit documents: BOTNEXA_MASTER_AUDIT_2026-12-23.md and BOTNEXA_MASTER_FEATURE_TRACKER.md. These distinguish implemented code from local-only UI, preparation-only migrations and gated APIs.
- Major audit findings: workspace business records and AI Studio drafts are localStorage-only; account routes are protected by the default-off account release gate; account, AI Studio and business-operations migrations are preparation-only; there is no verified public widget loader/publish lifecycle; customers, inventory, orders, finance and projects have no production CRUD APIs; billing, sales CRM, human handoff and cost analytics are not implemented.
- A tenant-scoped Services API and AI Studio cloud API source exist, but they are gated behind account authentication and their production schemas are not confirmed applied. Do not enable the account gate or apply optional migrations without a reviewed ownership model, production schema inventory, backup/rollback, rate limits, email/domain plan and explicit release approval.
- Worker deployment smoke tests confirmed D1 connectivity, but the live production table inventory and live value of ACCOUNT_AUTH_ENABLED were not directly inspected. Physical Android Chrome UI testing and a real end-to-end visitor AI conversation remain outstanding.
- Master tracker baseline: 31 items — 3 green (verified), 15 blue (partial/in progress), 13 red (not implemented/not released). Update counts and evidence as work progresses; never promote a planned or local-only feature to green.
- Next phase: complete the foundation/tenant release review, then securely activate cloud AI Studio and knowledge sources before building the public widget. Continue with the user's A-to-Z audit rule: inspect all related surfaces, test the whole change, verify deployment, and issue one consolidated report. Never claim inaccessible/live-unverified areas are checked.

## Remsy identity and free-first AI release review — 2026-12-25

- The current assistant persona spelling is exactly **Remsy** (capital R, lowercase emsy); **BOTNEXA** remains the platform name. This supersedes the older 2026-12-23 uppercase “Remsy” wording above. User-facing names and documentation must use Remsy; retain legacy technical identifiers only where changing them would break compatibility.
- PR #258 remains **open, draft, unmerged** on `botnexa-remsy-identity-full-audit`. Latest confirmed head: `15b43f1b7762e0eacd9aa4e52658e238276e64fc`.
- Validate BotNexa run #1250 (`51767006523`) completed successfully for that exact head. This is automated repository validation only; it does not prove a live Workers AI request, streaming round-trip, D1 persistence, or physical Android/desktop visual QA.
- Cloudflare Workers AI is the zero-budget-first provider using the `AI` binding and `@cf/zai-org/glm-4.7-flash`. The free allowance is limited (documented as 10,000 Neurons/day), not unlimited. OpenRouter remains optional; Claude API is not required. No paid overage is enabled.
- Production Worker and Pages deployment workflows are manual-only, require an explicit true confirmation input, and are restricted to `main`. Preview Worker deployment is manual-only, requires explicit confirmation, is restricted to this dedicated PR branch, and uses `wrangler.preview.jsonc` only.
- Preview Worker deployment has not been run. Preview D1 schema has not been applied. The configured preview URL is not confirmed live. Do not claim a live preview or AI test.
- Outstanding validation: apply the schema only to the isolated `botnexa-preview-db` after the user-approved Cloudflare dashboard/script step; configure separate preview admin credentials without sharing them in chat; then obtain explicit approval before any preview deployment. After that, test non-stream and streaming AI responses, English/Roman Urdu quality, and preview D1 persistence.
- No merge, production deployment, production D1 migration, paid-service activation, or external preview deployment has been authorized or performed in this phase. Continue safe code/documentation audits; preserve all explicit release gates.

## Active Remsy / Workers AI audit — 2026-12-25

- Active PR: #258, branch `botnexa-remsy-identity-full-audit`; status **Open / Draft / Unmerged**. Latest verified head at this update: `913aaa72f5a36624f3c3bdad4476c1aa3795a1a1`.
- Customer-facing assistant persona is exactly **Remsy** (capital R, lowercase emsy). **BOTNEXA** remains the platform name. Do not reintroduce Emmy, Ramsey, or Sophia as the assistant name.
- Cloudflare Workers AI is the zero-budget-first provider, model `@cf/zai-org/glm-4.7-flash`; OpenRouter remains optional. The Cloudflare model documentation lists GLM-4.7-Flash among models available on the Workers Free plan, subject to quota and capacity. Never promise unlimited free inference.
- Provider adapter: `workers-ai-provider.js`; it normalizes native non-stream responses and native/OpenAI-style SSE chunks into the existing Worker chat contract.
- Production configuration `wrangler.jsonc` has the `AI` binding and defaults `AI_PROVIDER=workers-ai`. Dedicated isolated Preview Worker config is `wrangler.preview.jsonc`, named `botnexa-api-preview`, bound to D1 `botnexa-preview-db`, and uses separate rate-limit namespaces.
- PR validation run #1292 passed for commit `913aaa72`. Cloudflare Git integration reports a PR version preview at `https://9d3faaa0-botnexa-api.mfiqoo.workers.dev`; this is not the separately gated dedicated Preview Worker.
- The preview D1 schema has **not** been applied yet. Follow `PREVIEW-DATABASE-SETUP.md` only against `botnexa-preview-db`; never run these migrations against production. Do not run `account-foundation-migration.sql`.
- Live Workers AI inference, D1 persistence, end-to-end streaming, English/Roman Urdu quality, and physical Android Chrome/desktop UI checks remain unverified.
- No PR merge, production deployment, dedicated Preview Worker deployment, production D1 migration, paid-service activation, or secret change has been performed. Preserve all manual approval gates.


## Same-origin account hosting audit — 2026-12-26

- Rechecked `AUTH_CLOUD_WORKSPACE_DEPLOYMENT_PLAN.md`, `ACCOUNT_AUTH_RELEASE_CONTRACT.md`, `worker.js`, `wrangler.jsonc`, `wrangler.preview.jsonc`, and the deployed-asset source tree.
- The cross-site account-cookie concern is a known release blocker, not a newly discovered runtime failure: the public GitHub Pages site and the `workers.dev` API are different sites; `bn_account` is intentionally `Secure; HttpOnly; SameSite=Strict`; credentialed cross-site access is not enabled. Do not weaken the cookie or enable credentialed wildcard CORS.
- Important correction to the proposed no-purchase same-origin staging path: Wrangler already declares an `ASSETS` binding for `./public`, but this alone does not make the actual BotNexa app same-origin. `public/index.html` currently redirects to GitHub Pages, the main Worker `GET /` handler returns JSON, and the Worker fetch handler has no `env.ASSETS.fetch(request)` fallback. Therefore the documented static-asset staging path is **not implemented end-to-end** and must not be described as ready.
- The `/account/*` release gate remains default-off unless `ACCOUNT_AUTH_ENABLED === "true"`; account D1 migration, registration/login/email flows, and production enablement remain gated. Preserve `SameSite=Strict` and the default-off release gate.
- Safe next implementation phase: design and test a deliberate same-origin frontend serving path (correct app entry and asset paths, Worker routing/fallback, cache and security headers, SPA fallback only where appropriate, and preview smoke coverage) before any account activation. Keep GitHub Pages as fallback until the same-origin app is verified end-to-end.
- No production configuration, secret, D1 schema, deployment, merge, or account-auth enablement was changed during this audit.



## Same-origin static frontend staged in PR branch — 2026-12-26

- Implemented a complete same-origin static asset package under `public/` on `botnexa-remsy-identity-full-audit`: real `index.html`, `welcome.html`, `workspace.html`, `privacy.html`, landing/workspace stylesheets, PWA manifest/service worker, voice helper, Remsy avatar, and icon.
- The staged landing page now uses `const API_BASE=""`; API calls therefore target the current Worker origin. Admin links in the staged landing/workspace pages use relative `/admin` and `/admin/customization` routes.
- Wrangler already serves `./public` as static assets. Its Worker-first route list remains limited to `/api/*`, `/admin*`, and `/account/*`; ordinary pages/assets are served by the static asset layer, so no broad Worker-first catch-all or custom `ASSETS.fetch` fallback was added.
- Updated the staged PWA shell cache to v24 and included the privacy page and workspace stylesheet variants.
- Replaced redirect-only tests in `tests/static-hosting.test.mjs` with assertions for the same-origin page package, relative API/admin routes, required assets, PWA cache, and Wrangler route split.
- Updated `AUTH_CLOUD_WORKSPACE_DEPLOYMENT_PLAN.md` with implementation status and release constraints.
- This is branch-only code. CI for the new head must pass; static asset runtime, preview app, chat, admin, and physical Android/desktop checks are not yet verified. Keep GitHub Pages as public fallback until preview validation is complete. Keep `SameSite=Strict`, keep `ACCOUNT_AUTH_ENABLED` default-off, and do not apply account migrations, merge, or deploy without explicit approval.



## Same-origin hosting CI result — 2026-12-26

- Current PR #258 head: `3cf0b3b1d66aecc49bd434adb26f9e5ce829f8bc`.
- GitHub Actions validation run **#1319** (`51834900477`) completed successfully for that exact head: 21 successful steps, no failed steps. This includes the new `tests/static-hosting.test.mjs` assertions and the existing full Node test suite, syntax, PWA, SQL, and deployment-guard checks.
- CI #1318 had failed because the first static-hosting test incorrectly rejected the canonical GitHub Pages URL retained in the staged homepage metadata. Corrected the test to check that the actual navigation target is relative while allowing the existing canonical fallback URL. CI #1319 then passed.
- Same-origin hosting is code- and CI-validated only. No preview deployment or runtime test has been performed. Keep GitHub Pages as fallback, account cookie SameSite=Strict, account routes default-off, and all deployment/database/merge approval gates unchanged.



## Canonical-to-Worker frontend parity checks — 2026-12-26

- Added a regression test to compare the staged Worker static assets against their canonical root source files, including privacy page, stylesheets, voice helper, manifest, landing page, workspace page, and service worker.
- The landing/workspace/service-worker comparisons account only for the deliberate same-origin changes: relative API/admin routes and the staged PWA cache version/asset list. All other compared source assets must remain byte-identical.
- The first parity-test run (#1324) correctly exposed a test-fixture escaping mistake: newline markers in the test were double-escaped, so the canonical landing-page preconnect lines were not normalized. Corrected the test fixture; no application asset change was needed for that failure.
- GitHub Actions validation **#1325** passed for exact head `dbbc0d387bb69a10cc6e7947557a6480048d07c4`: 21 successful steps, zero failures. This validates the new parity regression test alongside the full existing suite.
- Same-origin hosting remains branch-only and not runtime-tested. Dedicated Preview Worker deployment still requires explicit user approval. No D1 migration, account-auth enablement, merge, production deployment, or public URL switch was performed.



## Expanded isolated Preview smoke checks — 2026-12-26

- Expanded `.github/workflows/worker-preview-deploy.yml` so the manual, explicitly confirmed isolated Preview deployment now checks the same-origin landing page, workspace, privacy page, manifest, service worker, icon, CSS files, voice helper, and Remsy avatar after deployment.
- The smoke test checks that the served landing page uses an empty same-origin API base and that landing/workspace admin links are relative. It also verifies the static response's MIME-sniffing, frame, referrer, and same-origin resource headers.
- Added a Preview `/api/health` check that verifies the isolated Preview D1 binding can execute `SELECT 1` before AI request/stream smoke tests. This is a connectivity check only; it does not apply schema or create business conversations.
- Added regression tests to ensure the manual workflow retains those asset/header/D1 checks.
- CI #1328–#1331 exposed a test assertion that incorrectly expected each asset URL to be expanded literally, even though the workflow intentionally loops over an asset list. The test now checks the listed asset names in the loop. No application runtime behavior was changed by that correction.
- GitHub Actions validation **#1332** passed for exact head `e204b38e32645397c5a38b5b820cb7ecf5db2823`: 21 successful steps, zero failures.
- The workflow remains manual-only, restricted to `botnexa-remsy-identity-full-audit`, and requires `confirm_preview_deploy=true`. It has **not** been triggered. No Preview deployment, D1 schema migration, account-auth enablement, merge, or production deployment has occurred.

## Continuation checkpoint — 2026-12-29

- Latest identity branch: `botnexa-remsy-identity-full-audit`, head `8fa9fcadc9c0a85d683149d0be0415c0814f3944`, PR #258 remains open/draft/unmerged.
- GitHub validation run #1623 passed for that exact head. It completed the full Node suite (425 tests), Worker and frontend syntax checks, Workers AI adapter tests, D1/tenant-isolation SQL checks, preview binding isolation, and deployment approval-gate checks.
- Browser preview run #307 passed for the same head and generated artifact `botnexa-visual-preview-258`. This is a local static browser preview with mocked chat, not a deployed Worker/API integration test.
- Corrected a language-contract conflict: Remsy's server prompt had prohibited Urdu script and forced Pakistani Urdu into Roman Urdu even though the UI/voice layer supported Urdu script. Pakistani Urdu script is now the default; Roman Urdu remains available when requested or when the customer writes in Roman Urdu. Super Admin language choices now distinguish Automatic, Urdu script, Roman Urdu, English, English + Urdu script, and English + Roman Urdu. Regression coverage was added, and the complete CI run #1623 passed.
- Updated the master feature tracker to distinguish API source/tests from live features. Tenant-scoped customers, inventory, orders, finance, invoices, and payments APIs exist in the identity branch with regression tests, but all account routes remain behind `ACCOUNT_AUTH_ENABLED` default-off and the business-operations migration is preparation-only. Updated tracker counts: 4 green, 20 blue, 8 red. None of these cloud operations modules is live.
- Website scanning is tracked in a separate stacked PR chain: #261 (scanner), #262 (handler tests/hardening), #263 (security release-gate review), and #264 (dedicated `WEBSITE_SCAN_ENABLED` default-off gate). #263 and #264 remain open/draft/unmerged. Cloudflare documents outbound-fetch protections, but deployed staging verification across the initial request and every redirect is still required before enabling the scanner.
- PR #265, a temporary standalone Urdu-script change, was closed as superseded; the same changes are now part of PR #258 so the main-target CI validates them.
- No PR merge, production or Preview deployment, D1 migration, account-auth enablement, secret change, paid-service activation, or public URL switch was performed. Keep all existing explicit approval gates.

## Latest continuation — 2026-12-29 (login route verification)

- Added an integration-style regression test for successful `POST /account/login`: it verifies both email and trusted Cloudflare IP rate-limit buckets are incremented, only a verified active account can receive a session, the cookie is Secure/HttpOnly/SameSite=Strict, and the raw password/email are not included in the session insert.
- Exact head: `2da7fbee2ef3ada38924b3762604961aeef69c6e`.
- GitHub validation run #1625 passed: 426 Node tests, 0 failures, plus Worker/frontend syntax, account security, Workers AI adapter, account schema, D1 tenant-isolation, preview binding and deployment-gate checks.
- Browser preview run #309 passed for the same head. Preview is static/local with mocked Remsy chat; it is not a deployed Worker/API test.
- PR #258 remains open, draft and unmerged. No deployment, migration, merge, secret change, or account-auth enablement occurred.

## Continuation checkpoint — account release contract audit (2026-12-29)

- Reviewed `account-security.js`, account Worker routes, account route tests, `ACCOUNT_AUTH_RELEASE_CONTRACT.md`, and the master feature tracker.
- Found and corrected contradictory documentation: `POST /account/login` is implemented in Worker source and regression-tested, but it is behind the default-off `ACCOUNT_AUTH_ENABLED` gate and has not been verified deployed. Registration, verification, verification resend and password-reset HTTP routes are not exposed.
- Updated the release contract to state source-only status clearly; passing tests do not prove a live deployment. Corrected tracker rows 11 and 12 to distinguish login source/tests from unimplemented public self-service flows.
- Latest tested code revision: `2da7fbee2ef3ada38924b3762604961aeef69c6e`; full CI run #1625 passed (426 tests, zero failures) and browser preview #309 passed.
- Latest documentation revision: `0322e3b0c78d0c488196c34b381a851080eda91f`; full CI run #1628 passed; browser preview #312 passed and uploaded its visual artifacts.
- PR #258 remains open, draft and unmerged. Account schema migration is preparation-only; email delivery is not integrated; account release flag, D1 schema and secret configuration were not inspected or changed.
- No deployment, migration, merge, secret change, public URL switch or paid service activation was performed.

## Continuation checkpoint — account release-gate regression (2026-12-29)

- Audited the existing registration helper and account release boundaries. Registration helper already atomically prepares a pending user, initial business, owner membership and hashed verification token; registration/verification/recovery HTTP endpoints remain intentionally unexposed because email delivery and release prerequisites are incomplete.
- Added a Worker route regression test proving that, when `ACCOUNT_AUTH_ENABLED` is absent, login, identity, business, profile, registration, verification and password-reset paths all return 503 with no-store and never touch the D1 binding.
- Code/test commit: `5a495184d8ca5f6c75824d4e016ebf293f959a26`.
- GitHub validation run #1630 passed. The run executed the full test/syntax/SQL/configuration workflow with no failures.
- Browser preview run #314 passed for desktop/mobile and uploaded visual artifacts. This remains a static local preview, not a deployed Worker/API integration test.
- PR #258 remains open, draft and unmerged. No email sent, no provider account or API key configured, no account schema migration applied, no account gate enabled, and no preview/production deployment performed.
- Next safe work: strengthen email delivery design and verification/recovery route contracts without exposing endpoints until an approved provider/domain, schema, rate-limit secret, and explicit release authorization exist.


## Continuation checkpoint — account security route audit (2026-12-29)

- Rechecked exact PR #258 head `321541fb9416ddda1f9f4efc4f8c72c0fe9992a1`. GitHub validation run #1633 and browser preview run #317 both completed successfully for that exact commit.
- Audited `worker.js` and `account-security.js`: `POST /account/login` is the only public self-service account route exposed in source. It remains behind default-off `ACCOUNT_AUTH_ENABLED`; it enforces exact same-origin Origin, JSON content type, bounded request body, normalized email/password validation, independent email + trusted Cloudflare-IP rate-limit buckets, and returns a hardened account cookie only after verified credentials and session creation.
- Registration, email verification, verification resend and password-reset HTTP routes remain unexposed. Their helper functions exist for token issuance/consumption and account preparation, but no email delivery provider is configured and no live route should be added or enabled until the release prerequisites and explicit approval are met.
- The security helper tests already cover hashed one-time tokens, purpose binding, expiry, single-use conditional updates, D1 failure handling, token replacement, and password-reset session revocation. Route tests cover origin/content-type/body validation, missing trusted IP, missing limiter secret, rate-limit exhaustion, default-off gate behavior and D1 non-access when disabled.
- No new code change was necessary during this audit; no claim is made that any of these account routes are deployed or live.
- PR #258 remains open, draft and unmerged. No email sent, provider selected/configured, D1 migration applied, account gate enabled, secret changed, preview/production deployment performed, or public URL switched.
- Next safe work: continue reviewing the release contract and migration/tenant-ownership preflight requirements. Keep all account routes disabled until the complete release checklist and separate authorization are satisfied.


## Continuation checkpoint — existing business ownership migration preflight (2026-12-29)

- Confirmed the canonical `schema.sql` defines the legacy Admin-managed `businesses` table, while the account foundation migration adds `business_memberships` without assigning owners to existing business rows.
- This is an important release boundary: repository schema cannot prove the live D1 contents, and no automatic owner assignment is safe. Existing businesses must not be mapped to a guessed user or the first registering account.
- Added a mandatory preflight section to `ACCOUNT_AUTH_RELEASE_CONTRACT.md`: read-only live schema/data inventory, verified per-business owner manifest, orphan/duplicate/reference checks, isolated dry-run, backup and tested rollback, backward compatibility for Admin and public chat, and separate explicit migration approval.
- Contract update commit: `2b4ea649096958117efb27043469192f47e054cf`. No production D1 inspection, export, migration, deployment, ownership assignment, or account gate change occurred.
- Documentation head validation #1635 succeeded for prior head `77834e6b4aedb9d24980f9ce503c03f314579b35`; visual preview #319 was still in progress at the last poll. The new documentation commit requires its own CI and preview results.


## Continuation checkpoint — legacy Admin route guard regression (2026-12-29)

- Validation #1637 and visual preview #321 both succeeded for documentation head `0a0759c9ff35eb7be94c6dc642d0fe2e4eb7a22e`.
- Reviewed the legacy Admin business/profile/conversation handlers. The Worker checks the existing authenticated Admin session before invoking these handlers; the handlers then keep conversation/message queries scoped by both business and conversation IDs.
- Added a regression test covering unauthenticated GET/POST/PUT/DELETE access to legacy business profile, business management and conversation routes. Each request must return 401 before any D1 prepare/batch call. Test commit: `65c55ad8ee198227932af11e12b6a32e461f1885`.
- This strengthens source-level route guard coverage; it does not establish deployed behavior or a live tenant-membership authorization path for the new account routes. Existing Admin remains the legacy global operator, while new account membership routes remain default-off.
- The new test commit requires its own validation and visual preview. No production migration, preview deployment, merge, account gate enablement, or live data change occurred.

## Continuation checkpoint — validation and tenant schema review (2026-12-29)

- Latest PR head `8d56b5514050b6d82fffe3b4423ab94077526daf`: Validation #1640 succeeded and visual preview #324 succeeded.
- The legacy Admin unauthenticated-route regression test commit `65c55ad8ee198227932af11e12b6a32e461f1885` passed Validation #1638. Its separate visual preview #322 was cancelled after a newer branch head superseded it; the later current-head preview #324 succeeded.
- Reviewed the combined SQLite schema validator. It applies base schema, business-profile, tenant-integrity, account-foundation, AI Studio and business-operations migrations in an isolated in-memory SQLite database with foreign keys enabled. It exercises cross-tenant reference rejection, membership ownership constraints, AI Studio clone/knowledge isolation, operations records, order lifecycle, invoice snapshots, and payment integrity.
- Confirmed account foundation migration creates no users and assigns no ownership to existing businesses. Business operations tables rely on explicit business memberships for creator foreign keys; migration remains preparation-only.
- No production D1 inventory, migration, backup, account gate change, email provider setup, preview deployment, merge or production deployment occurred.
