# BotNexa — Master Feature Tracker

Audit snapshot: 2027-01-02  
Source: inspected `remsy-expansion-roadmap` branch; distinguish branch code from deployed/live evidence.

## Status rules
- 🟢 Complete and verified: implementation, relevant tests, and deployment/verification evidence exist.
- 🔵 In progress or partially available: some code or local functionality exists, but activation, integration, or live/device verification remains.
- 🔴 Not implemented or not released: requirements, UI placeholders, or preparation-only schema do not count as implementation.

## Master list (36 items)

| # | Feature | Status | Verified state / remaining work |
|---:|---|---|---|
| 1 | Canonical BotNexa identity and REMSY assistant naming | 🟢 | REMSY standardized in deployed UI, Worker prompt, voice labels, workspace, avatar assets, privacy copy, docs and regression tests. |
| 2 | Public website publishing | 🟢 | Website publishing and GitHub Pages deployment completed successfully. |
| 3 | Cloudflare Worker deployment and basic smoke checks | 🟢 | Worker deployment succeeded; homepage, workspace, icon, D1 health, public settings and invalid-chat preflight checks passed. |
| 4 | Public AI chat and successful live AI response | 🔵 | Chat endpoint and OpenRouter integration exist; real end-to-end visitor conversation was not manually verified in this audit. |
| 5 | Business-specific profile context for chat | 🔵 | Worker reads selected business context; live profile-to-chat behavior and tenant-specific answer quality need practical verification. |
| 6 | Admin login and session protection | 🔵 | Eight-hour HMAC session tokens now validate issued-at and exact lifetime; cookies use Secure, HttpOnly and SameSite=Strict. Regression tests and Cloudflare Worker deployment/live D1 smoke checks passed. Admin sessions remain stateless with no immediate server-side revocation; real device sign-in still needs manual acceptance. Admin site-settings writes now reject missing/foreign Origin before any D1 access; dedicated regression tests and deployed Worker smoke checks passed (PR #226). |
| 7 | Admin business creation/profile management | 🔵 | Admin supports business creation/listing, separate profiles, service/pricing text catalogue, profile backup/restore, customer links, and per-business Active/Inactive controls (PR #233). PR #235 fixes profile saves so they no longer reactivate paused businesses; full validation #1010/#1012, Worker deploy #98 and live D1 smoke passed, Pages #541 passed. PR #237 adds a passing regression test that inactive businesses are rejected before AI calls or chat writes (PR validation #1013; main validation #1018). The latest tracker-doc commit passed main validation #1020; Pages publish #548 was pending at last check. Manual authenticated Admin workflow and multi-business save/reload still need verification. |
| 8 | Admin customer-conversation inbox | 🔵 | Existing Admin inbox remains read-only and Super Admin-only. PR #267 adds preparation-only control schema, buffered business-chat output, tenant-scoped account conversation list and bounded message-history reads, owner/admin versioned takeover/resume with audit events, and a default-off outbound ownership gate with pre-generation/pre-persist/post-persist checks and undelivered-message cleanup; customer messages are retained when handoff blocks AI; staff remains read-only. GitHub Actions run 1901 passed full tests, inbound-handoff/default-off gate regressions, SQLite migration/tenant-isolation checks, and exact takeover/resume compare-and-swap with stale-write/audit-event rejection. Residual final-check/network race remains; no production D1 migration, business-account inbox UI, agent reply transport, assignment or live handoff is verified; customer-side handoff status is displayed; canonical/Worker landing pages and PWA cache v28 passed static-hosting and conversation-ID persistence checks in run 1918. |
| 9 | Core D1 schema, business profiles and tenant-integrity rules | 🔵 | SQL and automated isolation tests pass; live production table/migration inventory was not directly inspected. |
| 10 | Public chat rate limiting | 🔵 | Worker binding and fail-closed tests exist; live threshold/429 behavior was not exercised in this audit. |
| 11 | Public self-service registration, login, email verification and password recovery | 🔴 | Routes are not exposed. Email provider/domain and production release gates remain incomplete. |
| 12 | Account sessions and business-membership APIs | 🔵 | Source and tests exist behind the default-off account release gate; account migration is preparation-only. Live gate value was not directly inspected. |
| 13 | AI Studio local draft experience | 🔵 | Drafts and knowledge are stored in this browser's localStorage; they are not cloud-synced or live agents. |
| 14 | AI Studio cloud persistence | 🔵 | Cloud API source and schema draft exist, but migration is preparation-only and routes are behind the account release gate. |
| 15 | Assistant publish, evaluation, versioning and rollback lifecycle | 🔴 | Draft CRUD is not a complete publish/test/rollback lifecycle; no verified live-agent publishing path. |
| 16 | Multi-source knowledge ingestion and retrieval/RAG | 🔴 | Current business profile fields and local text drafts are not a multi-source retrieval system. |
| 17 | Website embed/widget loader and per-site public agent endpoint | 🔴 | No production loader, public widget ID/domain allowlist or tenant-specific widget chat endpoint verified. |
| 18 | Cloud business-services CRUD | 🔵 | Tenant-scoped service API source exists behind the default-off account gate. PR #234 adds passing regression tests for tenant-scoped updates, staff write restrictions, membership denial, price validation, and gate-off/no-D1 behavior. The business-operations migration remains preparation-only; no production activation or live CRUD is verified. |
| 19 | Business customer records | 🔵 | Tenant-scoped account customer CRUD routes exist for owner/admin writes and owner/admin/staff reads; records are limited to the active business, bounded to 500 on listing, validated, and protected from deletion when linked orders exist. The table is in the preparation-only business-operations migration; account release gate/migration are not activated in production, and customer CRUD regression tests plus live acceptance remain outstanding. |
| 20 | Inventory management | 🔵 | Added tenant-scoped account inventory list/create/update API source on `remsy-expansion-roadmap`: owner/admin writes, owner/admin/staff reads, active-business and membership checks, 500-row list bound, validated non-negative stock, PKR minor-unit prices, tenant-local SKU uniqueness conflict handling, and item/business-scoped updates. Added focused API regression tests for tenant scoping, staff write denial, owner create, invalid quantity, duplicate SKU and update scoping. Tests/CI have not yet run on this new checkpoint; the operations migration and account gate remain preparation-only, so this is not live/production inventory. |
| 21 | Orders and order items | 🔴 | Schema draft only; no production order API or workflow. |
| 22 | Income/expense bookkeeping | 🔴 | Schema draft only; no production finance API or verified accounting workflow. |
| 23 | Business projects/work tracking | 🔴 | Schema draft only; no production project API. |
| 24 | Lead capture and sales CRM pipeline | 🔴 | Requirements documented; no verified lead ingestion, pipeline or outreach integration. |
| 25 | Packages, trials, subscriptions, invoices and payments | 🔴 | Requirements documented; no verified billing/subscription implementation. |
| 26 | Human handoff and external CRM/booking actions | 🔵 | PR #267 adds tenant-scoped account conversation reads, owner/admin versioned takeover/resume APIs, conditional audit-event writes, customer-message retention when AI is suppressed, and a default-off outbound ownership gate with regression coverage. Customer chat displays handoff status. Still partial: no account inbox UI, agent-authored reply transport, assignment, external CRM/booking provider actions, production D1 migration or live staff acceptance; final ownership-check/network-delivery race remains. |
| 27 | Browser voice input and reply speech | 🔵 | Browser microphone/TTS and local Urdu voice code exist; Android device quality remains unverified. Live phone-call mode remains disabled. |
| 28 | Analytics, usage quotas and model-cost monitoring | 🔴 | Rate limiting is not a full tenant usage/cost analytics or spend-alert system. |
| 29 | Privacy, retention, export and deletion controls | 🔵 | Privacy notices and local export/restore exist; complete server-side retention, deletion and tenant data export controls are not verified. |
| 30 | Cloud backup and restore | 🔵 | Workspace local backup/import exists; no verified cloud backup/restore process for tenant data. |
| 31 | Premium dark/silver UI and Android acceptance | 🔵 | Styling and responsive code exist, but full visual acceptance on the user's Android device has not been completed. |
| 32 | Admin login failed-attempt throttling and cooldown | 🟢 | Dedicated production/preview Worker limiter enforces 5 attempts per 60 seconds with fail-closed handling and regression tests. PR #223 merged; GitHub validation, Cloudflare Worker deployment, and live Worker/D1 smoke checks passed. Controlled repeated-attempt behavior should still be monitored in production. |
| 33 | Automated order confirmation by voice/IVR and WhatsApp | 🔴 | Added from the eTaps reference-video review. Planned only: provider-backed customer confirmation with explicit consent, keypad outcomes, approved WhatsApp follow-up, opt-out/suppression and call audit logs. No calling or WhatsApp provider connection is verified. |
| 34 | Customer order-history and risk review | 🔴 | Planned: staff-facing view of delivered orders, cancellations, returns-to-origin and evidence-based risk flags. Must avoid automatic accusations; provide explainable signals and human review. No risk engine or production customer-history API is verified. |
| 35 | Courier intelligence, delayed-shipment alerts and reconciliation | 🔴 | Added from the reference video: city/area courier performance with shipment counts, delivery/return/delay rates; expected-vs-actual COD settlements; parcel vs billed weight checks; delayed-shipment alerts/complaint workflow. Provider data/API access, tenant APIs, tests and UI are not implemented or verified. |
| 36 | Net-profit and returns-aware sales dashboard | 🔴 | Planned: separate gross sales from refunds/returns, product cost, shipping, courier deductions and other recorded expenses. No verified profitability calculation/dashboard is implemented. |

## Current counts
- 🟢 Complete and verified: 4
- 🔵 In progress / partially available: 18
- 🔴 Not implemented / not released: 15
- Total tracked items: 36

## Release safeguards
1. Do not promote localStorage drafts or UI placeholders as cloud features.
2. Do not apply preparation-only migrations to production without schema inspection, backup/rollback planning, tests and explicit approval.
3. Do not enable account routes until email delivery, account schema, rate limiting, same-site/auth design and ownership mapping are ready.
4. Do not advertise a widget, RAG, handoff, billing, cost analytics or voice-call capability until it is live and verified.
5. Update every row after implementation and tests; keep evidence and deployment commit with each green status.
6. Treat robocalls, WhatsApp messages and courier complaints as external actions requiring configured providers, explicit business approval, customer consent/opt-out handling and delivery evidence.
