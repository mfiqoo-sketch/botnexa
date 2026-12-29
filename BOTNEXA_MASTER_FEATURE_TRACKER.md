# BotNexa — Master Feature Tracker

Audit snapshot: 2026-12-29
Source of truth: GitHub main and verified workflow results.

## Status rules
- 🟢 Complete and verified: implementation, relevant tests, and deployment/verification evidence exist.
- 🔵 In progress or partially available: some code or local functionality exists, but activation, integration, or live/device verification remains.
- 🔴 Not implemented or not released: requirements, UI placeholders, or preparation-only schema do not count as implementation.

## Master list (32 items)

| # | Feature | Status | Verified state / remaining work |
|---:|---|---|---|
| 1 | Canonical BotNexa identity and REMSY assistant naming | 🟢 | REMSY standardized in deployed UI, Worker prompt, voice labels, workspace, avatar assets, privacy copy, docs and regression tests. |
| 2 | Public website publishing | 🟢 | Website publishing and GitHub Pages deployment completed successfully. |
| 3 | Cloudflare Worker deployment and basic smoke checks | 🟢 | Worker deployment succeeded; homepage, workspace, icon, D1 health, public settings and invalid-chat preflight checks passed. |
| 4 | Public AI chat and successful live AI response | 🔵 | Chat endpoint and OpenRouter integration exist; real end-to-end visitor conversation was not manually verified in this audit. |
| 5 | Business-specific profile context for chat | 🔵 | Worker reads selected business context; live profile-to-chat behavior and tenant-specific answer quality need practical verification. |
| 6 | Global Admin login and session protection | 🔵 | Eight-hour HMAC session tokens now validate issued-at and exact lifetime; cookies use Secure, HttpOnly and SameSite=Strict. Regression tests and Cloudflare Worker deployment/live D1 smoke checks passed. Admin sessions remain stateless with no immediate server-side revocation; real device sign-in still needs manual acceptance. Admin site-settings writes now reject missing/foreign Origin before any D1 access; dedicated regression tests and deployed Worker smoke checks passed (PR #226). |
| 7 | Admin business creation/profile management | 🔵 | Admin supports business creation/listing, separate profiles, service/pricing text catalogue, profile backup/restore, customer links, and per-business Active/Inactive controls (PR #233). PR #235 fixes profile saves so they no longer reactivate paused businesses; full validation #1010/#1012, Worker deploy #98 and live D1 smoke passed, Pages #541 passed. PR #237 adds a passing regression test that inactive businesses are rejected before AI calls or chat writes (PR validation #1013; main validation #1018). The latest tracker-doc commit passed main validation #1020; Pages publish #548 was pending at last check. Manual authenticated Admin workflow and multi-business save/reload still need verification. |
| 8 | Admin customer-conversation inbox | 🔵 | Source and tests exist; live inbox use across two businesses was not manually verified. |
| 9 | Core D1 schema, business profiles and tenant-integrity rules | 🔵 | SQL and automated isolation tests pass; live production table/migration inventory was not directly inspected. |
| 10 | Public chat rate limiting | 🔵 | Worker binding and fail-closed tests exist; live threshold/429 behavior was not exercised in this audit. |
| 11 | Public self-service registration, login, email verification and password recovery | 🔵 | Responsive account UI and same-origin registration, verification, resend and password-reset routes now exist behind the default-off `ACCOUNT_AUTH_ENABLED` gate. One-time token helpers and route-boundary tests are reused. Live delivery remains blocked on Resend credentials, verified sender/domain, D1 migration and release secrets; no live account acceptance test has run. |
| 12 | Account sessions and business-membership APIs | 🔵 | Login, session validation/revocation, and tenant membership route source have regression coverage behind the default-off account release gate; the latest test covers successful login and hardened session creation. Account migration is preparation-only; live gate value and deployment were not inspected. |
| 13 | AI Studio local draft experience | 🔵 | Draft editing remains local-first. The new explicit cloud snapshot flow includes AI drafts/knowledge but does not yet turn drafts into published live agents. |
| 14 | AI Studio cloud persistence | 🔵 | Tenant-scoped workspace snapshot API and migration now cover profile, business records and AI drafts with optimistic revision checks; account gate and D1 migration remain off. |
| 15 | Assistant publish, evaluation, versioning and rollback lifecycle | 🔴 | Draft CRUD is not a complete publish/test/rollback lifecycle; no verified live-agent publishing path. |
| 16 | Multi-source knowledge ingestion and retrieval/RAG | 🔴 | Current business profile fields and local text drafts are not a multi-source retrieval system. |
| 17 | Website embed/widget loader and per-site public agent endpoint | 🔴 | No production loader, public widget ID/domain allowlist or tenant-specific widget chat endpoint verified. |
| 18 | Cloud business-services CRUD | 🔵 | Tenant-scoped service API source exists behind the default-off account gate. PR #234 adds passing regression tests for tenant-scoped updates, staff write restrictions, membership denial, price validation, and gate-off/no-D1 behavior. The business-operations migration remains preparation-only; no production activation or live CRUD is verified. |
| 19 | Business customer records | 🔵 | Tenant-scoped customer API source and regression tests exist in the identity branch. Account routes remain default-off; the business-operations migration is preparation-only and no live cloud CRUD is verified. |
| 20 | Inventory management | 🔵 | Tenant-scoped inventory API source and regression tests exist in the identity branch. Account routes remain default-off; the business-operations migration is preparation-only and no live cloud CRUD is verified. |
| 21 | Orders and order items | 🔵 | Tenant-scoped orders and order-items API source and regression tests exist in the identity branch. Account routes remain default-off; the business-operations migration is preparation-only and no live cloud workflow is verified. |
| 22 | Income/expense bookkeeping | 🔵 | Tenant-scoped finance API source and regression tests exist in the identity branch. Account routes remain default-off; the business-operations migration is preparation-only and no live accounting workflow is verified. |
| 23 | Business projects/work tracking | 🔵 | Tenant-scoped list/detail/create/update API and regression tests added on the identity branch; role checks, same-origin bounded JSON writes, validated status/date fields, and business-ID scoping are covered. Validation #1647 passed. Account routes remain default-off; no live cloud CRUD is verified. |
| 24 | Lead capture and sales CRM pipeline | 🔴 | Requirements documented; no verified lead ingestion, pipeline or outreach integration. |
| 25 | Packages, trials, subscriptions, invoices and payments | 🔵 | Tenant-scoped invoice and payment API source plus regression tests exist in the identity branch. Packages, trials, subscriptions, customer billing activation and payment-provider integration remain unimplemented; account routes and migration are not activated. |
| 26 | Human handoff and external CRM/booking actions | 🔴 | Behavior requirements exist; no configured live staff handoff/action integration verified. |
| 27 | Browser voice input and reply speech | 🔵 | Browser microphone/TTS and local Urdu voice code exist; Android device quality remains unverified. Live phone-call mode remains disabled. |
| 28 | Analytics, usage quotas and model-cost monitoring | 🔴 | Rate limiting is not a full tenant usage/cost analytics or spend-alert system. |
| 29 | Privacy, retention, export and deletion controls | 🔵 | Privacy notices and local export/restore exist; complete server-side retention, deletion and tenant data export controls are not verified. |
| 30 | Cloud backup and restore | 🔵 | Workspace local backup/import exists; no verified cloud backup/restore process for tenant data. |
| 31 | Premium dark/silver UI and Android acceptance | 🔵 | Styling and responsive code exist, but full visual acceptance on the user's Android device has not been completed. |
| 32 | Admin login failed-attempt throttling and cooldown | 🟢 | Dedicated production/preview Worker limiter enforces 5 attempts per 60 seconds with fail-closed handling and regression tests. PR #223 merged; GitHub validation, Cloudflare Worker deployment, and live Worker/D1 smoke checks passed. Controlled repeated-attempt behavior should still be monitored in production. |

## Current counts
- 🟢 Complete and verified: 4
- 🔵 In progress / partially available: 20
- 🔴 Not implemented / not released: 8
- Total tracked items: 32

## Release safeguards
1. API source and passing unit tests do not equal a live cloud feature. Account routes remain behind `ACCOUNT_AUTH_ENABLED` and the business-operations migration remains preparation-only; do not describe customers, inventory, orders, finance, invoices or payments as active cloud modules.
2. Do not promote localStorage drafts or UI placeholders as cloud features.
3. Do not apply preparation-only migrations to production without schema inspection, backup/rollback planning, tests and explicit approval.
4. Do not enable account routes until email delivery, account schema, rate limiting, same-site/auth design and ownership mapping are ready.
5. Do not advertise a widget, RAG, handoff, billing, cost analytics or voice-call capability until it is live and verified.
6. Update every row after implementation and tests; keep evidence and deployment commit with each green status.

## Latest audit checkpoint — 2026-12-29

- PR #258 head `8d56b5514050b6d82fffe3b4423ab94077526daf`: validation #1640 and visual preview #324 both succeeded.
- Legacy Admin route guard regression coverage is included: unauthenticated profile, business-management and conversation requests must return 401 before D1 access. Validation #1638 passed for the test commit; the superseded preview #322 was cancelled, then the newer head preview #324 passed.
- The isolated schema validator exercises the full migration sequence with SQLite foreign keys enabled and checks tenant-crossing references across conversations/messages, memberships, AI Studio, customers, inventory, orders, finance, invoices and payments.
- This does not verify production data or deployed tenant behavior. Existing-business ownership remains unmapped; account and business-operations migrations remain preparation-only; `ACCOUNT_AUTH_ENABLED` remains a separate default-off release gate.


## Business projects API checkpoint (2026-12-29)

- Added `GET /account/businesses/:businessId/projects` and `GET /account/businesses/:businessId/projects/:projectId` for tenant-scoped reads.
- Added `POST /account/businesses/:businessId/projects` and `PUT /account/businesses/:businessId/projects/:projectId` for owner/admin writes. Staff are read-only.
- Writes enforce same-origin JSON, a 12 KiB body limit, project name/description limits, allow-listed statuses, and real calendar-date validation.
- Every query is scoped by business ID; creates record the authenticated member, and updates require both project and business identifiers. No delete route is exposed.
- Regression coverage includes list/detail scoping, creator identity, role restrictions, no-membership rejection, invalid dates/statuses, cross-origin/content-type rejection, default-off gate, and cross-tenant update rejection.
- Validation #1647 succeeded; aggregate Node test run passed 442/442. The initial run exposed a due-date regex escaping defect; it was corrected and the full suite passed on the next commit.
- This remains branch-only source. Account authentication is still default-off; no production migration, merge, or deployment occurred.


## Account login and workspace boundary audit (2026-12-29)

- Re-audited the Worker `POST /account/login` route and `account-security.js`: same-origin JSON, bounded request body, normalized email/password checks, separate keyed email and trusted Cloudflare-IP rate-limit buckets, generic credential failures, verified active-account requirement, hashed server-side session token, and Secure/HttpOnly/SameSite=Strict cookie are enforced by source and regression tests.
- Login, account identity, business membership, logout, and default-off gate behavior have dedicated tests in `tests/account-routes.test.mjs`, `tests/account-rate-limit.test.mjs`, and `tests/account-security.test.mjs`. This is source/test evidence only, not a live sign-in acceptance test.
- The workspace intentionally remains local-first: business profile, AI Studio drafts/knowledge, and services/customers/orders/inventory/finance/projects are stored in browser localStorage. The interface identifies this as device storage; no cloud sync is claimed.
- Do not wire the current workspace forms to tenant-cloud APIs until account login UI, account release gates, D1 migration/ownership mapping, and explicit preview deployment approval are ready. Do not expose login as an available user flow while `ACCOUNT_AUTH_ENABLED` is default-off.
- Current PR head `acde1ad8024ea61a13a1e3f4590205411272132b`: Validation #1648 and Visual Preview #332 both completed successfully. Preview artifacts are screenshot/automated UI evidence, not proof of a live cloud account service.


## Account access, email recovery and workspace cloud sync checkpoint (2026-12-29)

- Added `/account/register`, `/account/verify-email`, `/account/resend-verification`, `/account/request-password-reset`, and `/account/reset-password` Worker routes. They reuse hashed one-time tokens, enforce same-origin JSON for writes, use dedicated rate-limit scopes, return generic account-existence responses, and remain behind `ACCOUNT_AUTH_ENABLED`.
- Email delivery is integrated with the Resend HTTP API but is intentionally fail-closed unless `RESEND_API_KEY`, `ACCOUNT_EMAIL_FROM`, and HTTPS `PUBLIC_APP_URL` are configured. No provider credentials or sender domain were configured and no email was sent.
- Added a responsive account page for registration, sign-in, verification resend, and password recovery.
- Added `business_workspace_state` preparation migration and tenant-scoped GET/PUT API for profile, business records, and AI drafts. Writes require owner/admin membership, same-origin JSON, strict payload bounds, and optimistic revision compare-and-swap.
- Added an explicit workspace UI to select a linked business, load an existing cloud snapshot before replacing it, and save a revisioned snapshot. The default browser experience remains local-first until the account gate, migration and ownership mapping are enabled.
- Added route-boundary and cloud-sync tests. Browser-preview checks use mocked account endpoints and do not prove live D1, email, or account availability.
- No production D1 migration, account gate activation, email send, preview Worker deployment, PR merge, or production deployment was performed. A real isolated Worker/D1 account acceptance test remains outstanding.

## Account sign-in UI checkpoint (2026-12-29)

- Added a responsive dark/crimson business sign-in page at `/account-login.html` with email/password fields, accessible status messaging, same-origin JSON POST to `/account/login`, and explicit disabled-service messaging.
- Added Business Sign in navigation links to desktop and mobile landing navigation; staged Worker landing/workspace assets are synchronized with canonical source.
- Added automated UI safety/accessibility tests and static asset checks. These changes are branch-only and awaiting the current validation and visual-preview workflows.
- This is an interface, not a live account service. The account gate remains default-off; no registration, email delivery, verification, password recovery, cloud data sync, D1 migration, preview deployment or production change is activated.
