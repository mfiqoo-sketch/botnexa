# Remsy Inbox Implementation Gap Audit

**Audit branch:** `remsy-expansion-roadmap`  
**Audit date:** 2027-01-02  
**Purpose:** Record the verified starting point before implementing the next inbox increment. This is a source-code review, not a live deployment verification.

## Verified existing foundation

The repository already contains a basic admin customer-conversation inbox:

- The admin interface has a Customer conversations panel.
- An administrator selects a business, then loads its recent conversations.
- The UI supports message-preview search, refresh, CSV export, and a read-only conversation detail view.
- Conversation messages are rendered using DOM `textContent`, not HTML injection.
- The worker admin API lists up to 50 recent conversations for a selected business and returns up to 200 messages for a selected conversation.
- The existing admin conversation API supports GET and DELETE only; other methods return 405.
- Admin API access is gated by the signed `bn_admin` Super Admin session and same-origin checks are applied to state-changing conversation deletion.

The repository also contains an account-authentication foundation in `worker.js` and `account-security.js`:

- Account session authentication is used by account-facing routes.
- `/account/businesses` returns businesses joined through `business_memberships`, including each membership role.
- This is useful groundwork, but it does **not** establish that account users can access the admin inbox or that agent-level conversation permissions are enforced there.
- The current inbox route remains Super Admin-only; no verified mapping from account membership roles to inbox-agent permissions was found in the inspected route.

Relevant source files:
- `worker.js`
- `account-security.js`
- `tests/worker-conversation-history.test.mjs`
- `BOTNEXA_CONTEXT.md`
- `BOTNEXA_MASTER_FEATURE_TRACKER.md`

## What is not implemented by this baseline

The current inbox is a review tool, not yet a shared team-support workspace. The inspected inbox route and UI do not establish these capabilities as implemented:

- Account-member/agent access to the inbox with explicit conversation permissions.
- Conversation assignment to an authorized team member or team queue.
- Assistant/human/system control ownership.
- Takeover and explicit resume actions.
- Suppression of queued AI replies after human takeover.
- Customer-visible agent replies from the inbox.
- Internal notes, tags, priorities, SLA timers or notifications.
- Provider-backed WhatsApp, Instagram or Facebook conversations.
- Durable outbox/retry reconciliation for operator-sent messages.
- Full retention, redaction and tenant-scoped attachment lifecycle.

Do not treat the existence of `business_memberships` or account login as proof of agent authorization. Do not describe the existing read-only inbox as a live human-handoff feature.

## Safe next implementation sequence

1. Preserve the existing Super Admin login and business-scoped inbox routes.
2. Decide whether the first takeover increment is Super Admin-only or uses account members; do not infer agent permissions from membership roles without an explicit policy.
3. Define and test a D1 migration for conversation control state and audit events; migration remains preparation-only until separately reviewed and approved.
4. Add atomic server-side control transitions (assistant-owned → human-owned → assistant-owned) with actor authorization and audit events.
5. Add an outbound assistant guard that checks current control ownership immediately before dispatch; queued assistant replies must be suppressed after takeover.
6. Add agent reply/outbox persistence and delivery state only after authorization, idempotency and failure handling are tested.
7. Extend the admin UI with clear control state and explicit Take over / Resume actions.
8. Add concurrency, cross-tenant, role-denial, duplicate-event, failed-send and Android Chrome acceptance tests.
9. Add social channels only through approved official APIs, separate provider credentials and webhook verification.

## Release rule

Keep the feature labelled **read-only admin conversation inbox** until the full human-handoff acceptance suite passes in the target environment. A merged PR or green unit tests alone do not establish production deployment or live provider connectivity.
