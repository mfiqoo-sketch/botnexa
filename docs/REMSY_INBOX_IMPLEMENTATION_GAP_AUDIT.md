# Remsy Inbox Implementation Gap Audit

**Audit branch:** `remsy-website-knowledge-import`  
**Audit date:** 2027-01-02  
**Purpose:** Record the verified starting point before implementing the next inbox increment. This is a source-code review, not a live deployment verification.

## Verified existing foundation

The repository already contains a basic admin customer-conversation inbox:

- The admin interface has a Customer conversations panel.
- An administrator selects a business, then loads its recent conversations.
- The UI supports a message-preview search, refresh, CSV export, and a read-only conversation detail view.
- Conversation messages are rendered using DOM `textContent`, not HTML injection.
- The worker's admin API is described in the project handoff as listing the latest 50 conversations for a selected business and returning up to 200 messages for a selected conversation.
- The existing business-chat path persists successful customer/assistant turns in D1 and reconstructs model history from tenant-scoped D1 records. Browser-supplied stale history is ignored by the tested path.
- Existing automated tests cover D1 history read failure, atomic persistence failure, streaming persistence failure, and malformed provider stream events.

Relevant source files:
- `worker.js`
- `tests/worker-conversation-history.test.mjs`
- `BOTNEXA_CONTEXT.md`
- `BOTNEXA_MASTER_FEATURE_TRACKER.md`

## What is not implemented by this baseline

The current inbox is a review tool, not a shared team-support workspace. The inspected UI and the project feature tracker do not establish these capabilities as implemented:

- Agent/team accounts and conversation assignment.
- Agent roles and per-conversation permissions.
- Assistant/human/system control ownership.
- Takeover and explicit resume actions.
- Suppression of queued AI replies after human takeover.
- Customer-visible agent replies from the inbox.
- Internal notes, tags, priorities, SLA timers or notifications.
- Provider-backed WhatsApp, Instagram or Facebook conversations.
- Durable outbox/retry reconciliation for operator-sent messages.
- Full retention, redaction and tenant-scoped attachment lifecycle.

The master feature tracker explicitly marks human handoff and external CRM/booking actions as not implemented/released. Do not describe the existing read-only inbox as a live human-handoff feature.

## Safe next implementation sequence

1. Preserve the existing admin login and business-scoped inbox routes.
2. Define and test a D1 migration for conversation control state and audit events; migration remains preparation-only until separately reviewed and approved.
3. Add atomic server-side control transitions (assistant-owned → human-owned → assistant-owned) with actor authorization and audit events.
4. Add an outbound assistant guard that checks current control ownership immediately before dispatch; queued assistant replies must be suppressed after takeover.
5. Add agent reply/outbox persistence and delivery state only after authorization, idempotency and failure handling are tested.
6. Extend the admin UI with clear control state and explicit Take over / Resume actions.
7. Add concurrency, cross-tenant, role-denial, duplicate-event, failed-send and Android Chrome acceptance tests.
8. Add social channels only through approved official APIs, separate provider credentials and webhook verification.

## Release rule

Keep the feature labelled **read-only admin conversation inbox** until the full human-handoff acceptance suite passes in the target environment. A merged PR or green unit tests alone do not establish production deployment or live provider connectivity.
