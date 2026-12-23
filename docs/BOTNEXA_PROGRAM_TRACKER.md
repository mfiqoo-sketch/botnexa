# BotNexa — Numbered Program & RGB Progress Tracker

Last updated: 2026-12-23

## Reporting rules

Use one active numbered program at a time. Do not advance until its agreed scope is implemented, relevant tests pass, deployment succeeds where applicable, and verification evidence is recorded. Essential shared blockers may be addressed without changing the active program.

### RGB statuses

- 🟢 GREEN — Implemented, relevant tests passed, deployed, and verified.
- 🔵 BLUE — Active coding or implementation in progress. Show a measured percentage only when task-level evidence supports it.
- 🔴 RED — Not started.
- 🟡 YELLOW — Blocked by a documented error, dependency, permission, or decision.
- 🟣 PURPLE — Implementation complete; final review, integration, deployment, or verification remains.

Never infer completion from code presence alone. Record tests, deployment run/commit, smoke checks, blockers, and the next program. If evidence is missing, do not mark Green.

## Numbered program sequence

1. Business Management — business creation, profiles, settings, service catalogue and business-level configuration.
2. Customer Management — customer records, history and customer workflows.
3. Inventory Management — products, SKUs, stock quantities and alerts.
4. Order Management — orders, line items, statuses and history.
5. Finance Management — income, expenses, payments and reports.
6. Project Management — projects, tasks, deadlines and progress.
7. CRM & Lead Management — lead capture, pipeline, contact history and follow-up.
8. Packages & Subscription Management — packages, trials, subscriptions, invoices and payment states.
9. REMSY AI Knowledge System — business knowledge ingestion, retrieval and grounded answers.
10. REMSY Publish & Version System — evaluation, publishing, versions and rollback.
11. Website Integration — tenant-specific public agent endpoint and website widget/embed.
12. Voice & Language System — browser voice input/output and supported languages.
13. Human Support & Integrations — human handoff and explicitly approved external actions.
14. Analytics & Usage Monitoring — usage, quotas, model costs and reports.
15. User Accounts & Access — signup, login, verification, recovery and membership.
16. Security & Privacy — tenant isolation, sessions, retention, export and protection.
17. Admin & Super Admin — administrative controls and business workspace operations.
18. Premium UI/UX & Mobile — responsive design, animation, branding and device acceptance.
19. Final System Integration & Verification — end-to-end integration, regression tests, deployment and release checks.

## Current active program

### 01 — Business Management
- Status: 🔵 BLUE — initial code audit underway; no new implementation is claimed by this tracker entry.
- Existing evidence observed during audit: worker.js contains Admin business list/create/profile APIs and a Business Workspace UI; tests/admin-businesses.test.mjs covers listing, creation, profile load/save, origin protection, and inbox paths.
- Important limitation: account-level business services API is behind the default-off ACCOUNT_AUTH_ENABLED release gate. Do not enable the gate or run production migrations without explicit approval and a reviewed production schema, backup, rollback, ownership, email/domain, and rate-limit plan.
- Remaining work: map the complete Program 01 scope against current UI/API/schema; identify the smallest safe user-visible completion; add focused tests; run CI; deploy and perform live smoke verification where safe.
- Next program: 02 — Customer Management, only after Program 01 is genuinely complete and verified.

## Separate feature-count tracker

The previously confirmed 32-item feature tracker last reported 4 Green, 15 Blue, and 13 Red. This is a historical baseline, not a live audit. Do not carry these counts forward as current without rechecking every item. The 19 numbered programs above are delivery workstreams and are not a replacement for the 32 individual feature records.
