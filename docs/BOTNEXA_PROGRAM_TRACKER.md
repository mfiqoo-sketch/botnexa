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
- Status: 🔵 BLUE — implementation advanced; final scope and authenticated production verification remain. No percentage is claimed because the full task checklist is not yet measured.
- Existing Admin capabilities verified in source/tests: business creation and listing; separate business profiles; services/pricing/FAQ/contact/instructions; customer chat links; profile backup/restore; conversations inbox; global platform settings.
- New implementation: PR #233 adds per-business Active/Inactive controls. Inactive businesses are already rejected by the public chat lookup; the Admin can now pause/reactivate a business without deleting its profile or history.
- Tests: PR #233 validation run #1002 passed, including the full Node test suite, Worker syntax, workspace checks, and SQL/schema checks.
- Deployment: merged commit `3c737eb95a5651982ccbab29f0ec08f6f18cd582`; Worker deployment run #97 succeeded, including the live Worker/D1 smoke test. GitHub Pages publish run #535 is tracked separately.
- Additional service API verification: PR #234 merged after the full test suite passed (validation run #1006). Regression coverage now checks tenant-scoped service updates, staff write restrictions, membership denial, invalid price rejection before writes, and the default-off account gate without D1 access. This is test coverage only; it does not release cloud Services.
- Status-preservation fix: PR #235 merged as commit `bd91f3b12e768cfd84d2fc7f2736cd8d8a2bfc05`. Profile saves no longer force businesses to Active; regression test passed (PR validation #1010), main validation #1012 passed, Worker deploy #98 and live Worker/D1 smoke passed, and Pages publish #541 succeeded.
- Public pause enforcement: PR #237 adds an explicit test proving a known inactive business receives HTTP 404 before any AI-provider call or conversation/message write; PR validation #1013 and main validation #1018 both passed. Test merged as `457046c`; this adds confidence in existing pause behavior, with no runtime change.
- Latest documentation evidence rechecked on 2026-12-23: main validation run #1022 completed successfully on commit `54d33d7696111899d560feb3e323071f2cd5e023`; GitHub Pages Deploy run #724 and Pages Website Publish run #550 also completed successfully. These are documentation/static-site workflow results; they do not constitute a new Worker deployment or authenticated Admin workflow test.
- Remaining: manually verify the authenticated Admin pause/profile-save workflow against a real business; complete structured cloud service catalogue activation. `business_services` storage/API remains behind the default-off `ACCOUNT_AUTH_ENABLED` release gate and its preparation-only migration. Do not enable the gate or run production migrations without explicit approval and a reviewed schema, backup, rollback, ownership, email/domain, and rate-limit plan.
- Next program: 02 — Customer Management, only after Program 01 is genuinely complete and verified.

## Separate feature-count tracker

The previously confirmed 32-item feature tracker last reported 4 Green, 15 Blue, and 13 Red. This is a historical baseline, not a live audit. Do not carry these counts forward as current without rechecking every item. The 19 numbered programs above are delivery workstreams and are not a replacement for the 32 individual feature records.
