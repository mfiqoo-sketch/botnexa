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
- `authorizeAccountBusiness()` authenticates the account session and checks an exact `business_memberships` row. Its currently accepted role values are `owner`, `admin`, and `staff`.
- These are business-membership roles, not a dedicated agent-permission model. The inspected inbox route does not call `authorizeAccountBusiness()` and remains Super Admin-only.
- No verified per-conversation assignment, team queue, or granular agent permission checks were found. Account membership therefore provides a usable identity and tenant boundary, but it is not by itself sufficient to authorize every inbox action.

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
2. Use the existing account session plus `authorizeAccountBusiness()` as the tenant boundary for the first business inbox increment. Define an explicit role policy before enabling actions: initially restrict takeover/resume to `owner` and `admin`; keep `staff` read-only until granular permissions exist. Keep the separate Super Admin inbox route distinct.
3. Define and test a D1 migration for conversation control state and audit events; migration remains preparation-only until separately reviewed and approved.
4. Add atomic server-side control transitions (assistant-owned → human-owned → assistant-owned) with actor authorization and audit events.
5. Add an outbound assistant guard that checks current control ownership immediately before dispatch; queued assistant replies must be suppressed after takeover.
6. Add agent reply/outbox persistence and delivery state only after authorization, idempotency and failure handling are tested.
7. Extend the admin UI with clear control state and explicit Take over / Resume actions.
8. Add concurrency, cross-tenant, owner/admin allow, staff/viewer denial, duplicate-event, failed-send and Android Chrome acceptance tests.
9. Add social channels only through approved official APIs, separate provider credentials and webhook verification.

## Release rule

Keep the feature labelled **read-only admin conversation inbox** until the full human-handoff acceptance suite passes in the target environment. A merged PR or green unit tests alone do not establish production deployment or live provider connectivity.

## Additional outbound-path safety finding

The existing business chat route in `worker.js` reconstructs conversation history from tenant-scoped D1 records and persists successful turns. However, the inspected chat path does not read `conversation_control` before invoking the AI provider, and the streaming response path emits provider deltas while the response is being generated. Therefore, adding a takeover button or a control-state write alone would **not** guarantee that a response already in progress is suppressed.

Before enabling human takeover, the outbound implementation must:
- Check control ownership before starting an assistant generation.
- Revalidate ownership at the final customer-delivery boundary.
- For streaming responses, buffer or otherwise gate customer-visible deltas until the final ownership check succeeds; a pre-generation check alone leaves a race.
- Ensure the state transition and final-send decision have a concurrency-safe design. If the provider/network boundary cannot be made atomic, document the residual race and use a delivery architecture that can enforce the final check.
- Add tests where takeover occurs during generation, not only before a request begins.

This is a release blocker for claiming reliable human takeover. At the time of this audit finding, no runtime code had yet been changed.


## First runtime hardening increment (2027-01-02)

The business-chat streaming path has now been changed so provider deltas are accumulated server-side and are not forwarded individually to the browser. The completed business reply is emitted as one buffered delta only after the existing D1 turn-persistence batch succeeds. Non-business/public chat retains incremental streaming.

A regression test was added for both outcomes:
- Successful business-chat persistence releases exactly one complete buffered reply followed by `done`.
- Failed business-chat persistence releases no assistant text and emits an error.

This is a partial safety improvement, not a complete handoff implementation. The code still does **not** read or atomically validate `conversation_control` ownership/version before customer delivery. The final ownership gate, migration review/application, takeover/resume API, authorization, audit events and takeover-during-generation concurrency test remain mandatory release blockers. Do not label human takeover live.

## Migration tenant-integrity refinement (2027-01-02)

The preparation-only migration now creates a unique parent index on `conversations(id, business_id)` and uses composite foreign keys from both `conversation_control` and `conversation_control_events` to that pair. This makes a mismatched business/conversation pair rejectable by SQLite rather than relying only on application query discipline. The migration has still not been applied or executed against a database; SQL execution, foreign-key enforcement checks, rollback review and production approval remain outstanding.


## Audit-event tenant constraint and regression assertion (2027-01-02)

A follow-up review found the audit-event table still had a conversation-only foreign key after the first composite-key edit. This was corrected: both `conversation_control` and `conversation_control_events` now reference the exact composite `(conversation_id, business_id)` parent key. A source-level Node test now asserts the parent unique index exists, both composite foreign keys are present, and the old conversation-only FK pattern is absent. This is a static migration-contract regression test only; it has not been executed and does not replace running the SQL against a disposable SQLite/D1-compatible database with a negative cross-tenant insert test.


## Tenant-scoped control-state read endpoint (2027-01-02)

A read-only account endpoint has been added at
`GET /account/businesses/:businessId/conversations/:conversationId/control`.
It resolves the exact business membership through `authorizeAccountBusiness()`,
permits owner/admin/staff reads, and selects the conversation using both
`conversation_id` and `business_id`. A conversation without a control row is
reported as assistant-owned with version 0, matching the migration's default
state without silently creating or mutating database state. Non-GET methods
are rejected; missing account membership is denied. If the preparation-only
control table is not present in the bound D1 database, the endpoint fails
closed with a controlled 503.

This is an API foundation only. It does not provide conversation listing,
takeover/resume writes, assignment, event insertion, or a customer-delivery
ownership gate. The migration remains unapplied. Regression tests were added
for read-only method enforcement and unauthenticated denial, but no test run
or CI result is available for this commit yet.


## Versioned account takeover/resume actions (2027-01-02)

The account control endpoint now also accepts same-origin `POST` actions
`takeover` and `resume`. Only exact business members with owner/admin roles
may mutate control state; staff remains read-only. Each write requires an
integer `expectedVersion`. Takeover creates an initial human-owned version 1
only when the expected version is zero, or compare-and-swaps an existing
assistant-owned row at the supplied version. Resume compare-and-swaps only a
human-owned row. Control mutation and audit-event insertion are submitted in
one D1 batch; the event insert is conditional on the resulting owner, version,
business, conversation and write timestamp. Stale or invalid transitions
return 409, while missing conversations are rejected before mutation.

Regression coverage was added for owner takeover, admin resume, staff denial,
read-only method enforcement and unauthenticated denial. The test mock validates
the intended statement contract but is not a substitute for running the suite
against SQLite/D1. The runtime does not yet validate control ownership at the
final AI delivery boundary, list account inbox conversations, support
assignment or send agent-authored customer replies. The SQL migration remains
preparation-only and unapplied; do not label takeover as production-ready.


## Account inbox listing and versioned handoff controls (2027-01-02)

A tenant-scoped read-only list endpoint is now available at
`GET /account/businesses/:businessId/conversations`. It requires an exact
owner/admin/staff membership, checks the business is active, scopes the
conversation query by business ID, and returns at most 50 recent conversations
with the latest message preview. Staff may read the list but cannot change
control state.

The existing control endpoint now supports owner/admin-only POST takeover and
resume actions. Both require an expected version and use conditional D1 writes.
The control mutation and its audit event are issued in one D1 batch. Each
transition uses a unique write token stored in the control row's timestamp
field, so an unrelated or stale request cannot attach an audit event merely
because it happened in the same millisecond. A stale compare-and-swap returns
409. Added tests cover tenant-scoped listing, owner takeover, admin resume,
staff denial and stale-version conflict.

These APIs remain unverified by an executed test run. The PR's validation
workflow currently targets pull requests into `main`, while this draft PR is
based on `remsy-website-knowledge-import`; therefore no CI result is implied.
The validation workflow has been extended to execute the conversation-control
migration and reject cross-business control and audit-event inserts when it
does run. No migration has been applied to a live D1 database.

Critical remaining gap: the customer chat delivery path does not yet check
control ownership before AI generation or immediately before sending the
buffered response. A takeover can therefore still race an in-flight AI reply.
Agent-authored replies, assignment, notifications and live UI controls are
also not implemented. Do not label human handoff as production-ready.


## Automated validation result (2027-01-02)

GitHub Actions workflow `Validate BotNexa` completed successfully for PR
#267 at head commit `bf3bc118f311d58bf3555ec124ea3c515f9b0c09`
(run 1860). The run passed Worker JavaScript syntax, account security and
authentication tests, the complete `tests/*.test.mjs` suite, Workers AI
provider tests, website/workspace script checks, account schema validation,
and SQLite execution of the migration chain including
`conversation-control-migration.sql`. The migration validation inserted valid
control and audit-event rows and confirmed that cross-business control and
audit-event inserts are rejected by the composite foreign keys.

This is automated CI/SQLite validation only. It does not mean the migration
has been applied to production D1, nor does it verify Cloudflare deployment,
browser UI acceptance, agent message delivery, or the final AI ownership gate.
The PR remains Draft and unmerged.


## Default-off outbound ownership gate (2027-01-02)

The business chat Worker now supports the `CONVERSATION_CONTROL_ENABLED`
release flag. It is currently absent from Wrangler variables and therefore
remains off by default; no production setting was changed. When explicitly
enabled after the control migration is applied, business chat checks that the
conversation is assistant-owned before calling the AI provider, rechecks before
persisting the turn, and checks again after persistence immediately before
releasing the buffered answer. If takeover is detected after persistence, the
undelivered assistant message is removed from the tenant-scoped message row
before returning an error. A database read failure fails closed.

Regression tests cover an already human-owned conversation being blocked
before provider invocation and a takeover occurring during AI generation,
including suppression of the answer and cleanup of its undelivered assistant
message. GitHub Actions run 1866 passed the full Node test suite, Worker and
website syntax checks, account schema validation, and SQLite execution of the
conversation-control migration with valid and cross-business-negative control
and audit-event inserts.

This is a significant guard but not an atomic network-delivery guarantee: a
takeover can still occur in the narrow interval after the final D1 ownership
read and before the response reaches the customer. The feature flag is not
enabled, the migration is not applied to production D1, and no UI or agent
reply transport is connected. Do not label human handoff live or production
ready.


## Tenant-scoped conversation message history endpoint (2027-01-02)

Added `GET /account/businesses/:businessId/conversations/:conversationId/messages`.
It requires an exact owner/admin/staff membership, verifies the conversation
belongs to an active requested business, and reads the latest 200 messages using
both `conversation_id` and `business_id`, returned in chronological order. It
is read-only; no agent reply is sent or simulated.
A regression test verifies tenant-scoped query parameters and the result
bound. GitHub Actions runs 1870 and 1873 passed after these endpoint and test
changes, including the complete Node test suite and SQLite migration/tenant-
isolation checks. This validates the branch code but does not deploy the endpoint.


## Active-business guard for account inbox routes (2027-01-02)

The account conversation-control and message-history endpoints verify the
selected business is active after resolving the exact membership and before
reading or changing conversation data. Inactive businesses receive 404. A
regression test covers denial of takeover for an inactive business. GitHub
Actions run 1873 passed the full Node test suite and migration/tenant-isolation
checks after this change.


## Conversation lifecycle guard (2027-01-02)

Takeover and resume writes are now limited to conversations whose status is
`open`; closed conversations return 409 without a control-state or audit-event
write. The account control and message-history endpoints also require the
selected business to be active. Regression tests cover inactive-business and
closed-conversation denial. GitHub Actions run 1873 passed the active-business
checks, and run 1877 passed the closed-conversation guard and full validation
suite.


## Tenant-scoped control audit history (2027-01-02)

The authenticated control-state GET response now includes the latest 20
`conversation_control_events`, filtered by both conversation and business ID.
Owner/admin/staff can review the history; no write permission is granted by
this read. A regression test verifies the tenant predicates and event bound.
GitHub Actions run 1883 passed the full Node test suite and migration/tenant
isolation validation after this addition.


## Takeover during generation regression coverage (2027-01-02)

A dedicated test now simulates the conversation changing to human-owned while
the AI provider is generating. The Worker rechecks ownership before the D1
persistence batch and returns 409 without persisting the assistant reply.
This complements the post-persistence takeover test, which verifies the
undelivered assistant message is removed before customer delivery. GitHub
Actions run 1885 passed the full test suite and all migration/tenant-isolation
checks with this regression included.


## Handoff contract synchronization (2027-01-02)

The unified inbox/handoff contract has been updated to distinguish the current
partial Worker implementation from the future required outbox/atomic delivery
architecture. It now documents the account inbox APIs, versioned takeover and
resume, default-off ownership checks, passing regression coverage, and the
remaining final-check/network race. GitHub Actions run 1887 passed after this
documentation update.


## SQLite execution of takeover/resume compare-and-swap (2027-01-02)

The validation workflow now executes the same takeover upsert, resume update
and conditional audit-event SQL used by the Worker against an in-memory
SQLite database. It verifies initial takeover creates human-owned version 1,
a stale takeover produces no state or audit change, resume advances to
assistant-owned version 2, and only successful transitions create events.
GitHub Actions run 1889 passed this SQL execution together with the full test
suite, migration and cross-tenant checks. This is SQLite validation, not a
live D1 migration or production concurrency test.


## Preserve inbound customer messages during human ownership (2027-01-02)

When the default-off ownership gate finds a conversation is already human-owned,
or takeover occurs while AI generation is in progress before the persistence
batch, the Worker now saves the customer's inbound message without saving or
sending an assistant reply. The response indicates handoff with HTTP 409. If
ownership changes after the assistant turn was persisted, the assistant row is
removed while the customer message remains available to the team. Regression
tests verify both pre-generation and during-generation inbound persistence.
GitHub Actions run 1895 passed the full test suite with both inbound-handoff persistence regression tests.


## Default-off release gate regression (2027-01-02)

A regression test now confirms that when `CONVERSATION_CONTROL_ENABLED` is
absent, the Worker does not query conversation-control state and existing
business chat continues through the normal AI path. This protects production
behavior until the control migration and release gate are separately approved.
GitHub Actions run 1899 passed the full test suite with this default-off
assertion.


## Stale-resume SQL validation (2027-01-02)

The SQLite workflow check now also attempts a second resume with the old
version after the first resume succeeds. It verifies the stale update changes
zero rows and the corresponding conditional audit insert also changes zero
rows. GitHub Actions run 1901 passed the complete validation suite, including
both stale-takeover and stale-resume rejection.


## Customer-facing handoff status (2027-01-02)

The website chat client now recognizes both JSON `409` handoff responses and
streamed handoff error events. It keeps the customer's submitted message in the
chat history and displays that the message has been sent to the team, rather
than treating a successful handoff as a generic AI failure. This is only the
customer-side status presentation; there is still no business-account inbox UI
or agent-authored outbound reply transport. A static regression test covers
both response formats. GitHub Actions run 1907 passed the complete validation
suite with the synchronized Worker landing-page asset.


## PWA cache refresh for handoff-aware chat (2027-01-02)

The canonical and Worker-served service workers now use shell cache
`botnexa-shell-v28`, forcing existing installs to refresh the updated landing
page. The Worker-served `public/welcome.html` was synchronized with the
canonical source while retaining same-origin API configuration. Both JSON and
SSE handoff paths save the conversation ID so subsequent customer messages
continue in the same thread. Static-hosting, assistant UI and service-worker
cache assertions were updated. GitHub Actions run 1918 passed the full
validation suite, including the conversation-ID persistence assertions.



## Business inbox UI hardening checkpoint (2027-01-02)

The business-account inbox page is now present at `public/business-inbox.html`
and linked from the business workspace. It uses the account-derived business
selector, tenant-scoped conversation list and message-history endpoints, and
owner/admin versioned takeover/resume controls. Staff can read but cannot
change ownership. The page displays control audit history and explicitly
states that agent-authored replies and individual agent assignment are not
available.

A final UI review corrected two issues: the initial empty-state text now asks
the user to select a workspace rather than enter a business ID, and the
takeover/resume button remains disabled for closed conversations even after a
failed request. A regression assertion protects the closed-conversation
disabled state.

The remaining functional blocker is still agent-authored customer reply
delivery. The existing website chat is request/response based; persisting an
operator message in the messages table alone would not deliver it to a visitor.
A real reply feature needs a durable, idempotent outbound delivery path with
an active customer transport (for example, a verified website-chat polling or
websocket channel, or an approved external provider), authorization, delivery
status, retries, and takeover/assistant concurrency protection. Do not add a
fake “send” button or mark an agent reply as delivered without transport
confirmation. Individual agent assignment also remains unimplemented.

The latest UI hardening commits are `e726f599dea2ee23acef362115bbda3a3e6ec910`
and `1eb0f1ae6fe930a12f2e52bb8b47869da39f4d92`. The next validation run
must execute after these commits; the previously green run #2003 applies to
the earlier head `f1d8192`, not these later edits.
