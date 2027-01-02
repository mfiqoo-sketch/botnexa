# Remsy Unified Inbox and Human Handoff Contract

**Status:** Product and engineering specification only. This document does not claim that channel connections, inbox persistence, or live messaging are implemented.

## Goal

Give each business one reliable workspace for customer conversations across supported channels, with Remsy assisting agents while preserving operator control. A conversation must remain attributable to its tenant, customer, channel and assigned team member.

## Initial release boundary

Start with the existing website chat as the first fully supported channel. Design the channel adapter so WhatsApp Business, Instagram and Facebook can be added later through their official APIs and approved app permissions. Do not simulate a connected channel as live.


## Current branch implementation (PR #267 draft; not production release)

The repository now contains partial account-inbox APIs and control-state groundwork:

- `GET /account/businesses/:businessId/conversations`: active-business, exact-membership scoped list; owner/admin/staff read access; at most 50 recent conversations.
- `GET /account/businesses/:businessId/conversations/:conversationId/messages`: active-business and tenant scoped; returns the latest 200 messages in chronological order.
- `GET /account/businesses/:businessId/conversations/:conversationId/control`: reads control state and the latest 20 tenant-scoped audit events.
- `POST /account/businesses/:businessId/conversations/:conversationId/control`: owner/admin-only, versioned `takeover` and `resume`; only open conversations in active businesses may change ownership. Control update and conditional audit-event insert use one D1 batch. Staff remains read-only.

These account routes require the existing `ACCOUNT_AUTH_ENABLED` release gate and the preparation-only control migration. The migration has passed SQLite CI validation, including negative cross-business inserts, but has not been applied to production D1.

Business chat has a default-off `CONVERSATION_CONTROL_ENABLED` guard. When explicitly enabled, the Worker checks assistant ownership before generation, before persistence, and again after persistence immediately before releasing the buffered reply. If a conversation is already human-owned, or takeover occurs during generation before the turn is persisted, the customer's inbound message is saved for the team while no assistant reply is generated, persisted or sent. If takeover is detected after persistence, the undelivered assistant message is removed while the inbound customer message remains. GitHub Actions run 1895 passed the regression suite for these cases.

This remains partial groundwork: the flag is not enabled, there is no account inbox UI or agent-authored customer-message delivery, and a narrow race remains between the final D1 ownership read and network delivery. Do not describe human handoff as live or atomic.

## Core records

### Conversation
- Internal conversation ID and tenant ID.
- Channel type and provider conversation reference.
- Customer/contact reference scoped to the tenant.
- Status: `open`, `pending`, `waiting_on_customer`, `resolved`, `archived`.
- Assignment to an authorized team member or team queue.
- Priority, tags, created/updated timestamps and last-message timestamp.
- Current control owner: `assistant`, `human`, or `system`.
- Optional SLA policy reference and due timestamp.

### Message
- Internal message ID, conversation ID and tenant ID.
- Direction: inbound or outbound.
- Sender type: customer, assistant, agent, or system.
- Content type and normalized content; attachment metadata stored separately.
- Provider message reference, delivery state and timestamps where supplied.
- AI draft/answer provenance and knowledge source references where applicable.
- Redaction/deletion state and audit metadata.

### Assignment and audit event
- Actor, previous owner/assignee, new owner/assignee, reason and timestamp.
- Events for assignment, takeover, resume, resolve, reopen, outbound send, failed delivery and policy changes.
- Never rely only on mutable current-state fields to reconstruct who took control and when.

## Human handoff state machine

1. **Assistant-owned:** Remsy may respond according to tenant policy and approved knowledge.
2. **Handoff requested:** Remsy pauses automatic outbound replies and creates an agent task with the reason and conversation summary.
3. **Human-owned:** An authorized agent takes control. Remsy may provide private suggestions only if enabled; it must not send customer-facing replies.
4. **Resume requested:** An authorized agent explicitly returns control to Remsy.
5. **Assistant-owned again:** Resume is recorded in the audit log; the assistant rechecks current conversation context and policy before replying.
6. **Resolved:** Conversation is closed for active handling; a new inbound message may reopen it according to tenant settings.

The control owner must be checked atomically immediately before any outbound assistant send. A queued assistant reply must be cancelled or suppressed if a human takeover happened after the reply was generated.

### Required delivery-boundary design for the current website-chat stream

The `worker.js` business-chat handler now buffers provider output and does not forward partial provider `delta` events. It persists the completed turn before releasing the buffered reply. With the default-off `CONVERSATION_CONTROL_ENABLED` flag enabled, it checks assistant ownership before generation, before persistence and again after persistence immediately before delivery, cleaning up an undelivered assistant message if takeover is detected. A narrow race remains between that final D1 check and the network response; the current design is not an atomic network-delivery guarantee.

For the first reliable handoff implementation:
- Do not stream provider deltas directly to the customer while human-control state can change. Buffer the complete bounded assistant reply server-side first (or use an equivalent server-controlled draft/outbox).
- After generation completes, perform a concurrency-safe final ownership/version check against the conversation control record before making the reply customer-visible.
- Persist the accepted assistant reply and the corresponding outbound/delivery intent with an idempotency key in one durable transaction/batch where the storage model supports it.
- If the conversation is human-owned, the version changed, the control record is unavailable, or the final check fails, discard/suppress the assistant draft and return a neutral handoff/status event without exposing its text.
- A pre-generation check is still useful to avoid unnecessary provider work, but it is not the delivery authorization.
- If a future channel adapter sends through an external provider, the adapter/outbox worker must re-check control ownership at dispatch time and reconcile ambiguous provider outcomes. A database check cannot recall a message already accepted by an external provider.
- Keep reply buffering bounded by an explicit output limit and timeout; on overflow or timeout, fail closed and do not send partial content.

The minimum concurrency acceptance test must pause a generated response, commit a human takeover with a newer control version, then resume the generation path and prove that no assistant text is delivered or persisted as a customer-visible outbound message. Also test the inverse ordering (assistant delivery authorization wins first) and ensure exactly one outcome is recorded.

## AI response safety

- Ground business answers in the tenant's approved knowledge and authorized business records.
- If the answer is uncertain, sensitive, disputed, or outside the configured scope, offer handoff rather than inventing facts.
- Respect per-tenant language and tone settings, including Urdu script, Roman Urdu and English.
- Keep internal agent notes separate from customer-visible messages.
- Do not expose another customer's messages, files, orders or profile details.
- Do not train on tenant conversations by default; any optional use requires a clear, separate policy and consent.

## Channel adapter contract

Each channel adapter should provide:
- Inbound event validation and provider signature verification where supported.
- Normalization of sender, conversation, message, attachment and timestamp fields.
- Outbound send with provider-specific idempotency where available.
- Delivery/read receipt normalization where available.
- Rate-limit and retry classification.
- Provider capability discovery and connection health.
- Explicit unsupported-capability responses rather than silent degradation.

Channel credentials and tokens remain server-side and scoped to one tenant's connection. Never request or store personal account passwords.

## Tenant and permission rules

- Resolve tenant from the authenticated integration connection or verified website installation, never from an untrusted message payload.
- Enforce tenant scope on conversation, message, customer, attachment, assignment and search queries.
- Owners/admins manage channel connections and team permissions.
- Agents can access only permitted conversations and perform actions allowed by their role.
- Viewers are read-only and cannot send, assign, takeover or resume.
- Cross-tenant access denial tests are mandatory for every read/write path.

## Reliability and concurrency

- Deduplicate inbound provider events by provider event/message ID.
- Use an inbox/outbox pattern so inbound persistence and outbound delivery outcomes are durable.
- Use idempotency keys for outbound sends where supported.
- Record provider failures and expose retryable vs permanent errors to operators.
- Do not blindly resend an outbound message after an ambiguous timeout; reconcile provider state when possible.
- Prevent concurrent agents from silently overwriting assignment/control ownership; use version checks or transactional updates.
- A failed send must remain visibly failed/pending, not be presented as delivered.

## Attachments and privacy

- Validate file type, size and provider metadata before accepting attachments.
- Store files in tenant-scoped private storage with authorization on every access.
- Scan uploads where infrastructure supports it; reject unsafe or unsupported types.
- Use short-lived access URLs where applicable; never expose public bucket paths for private customer files.
- Apply retention, export and deletion rules to messages and attachments consistently.

## Operator experience

- Unified conversation list with search, status, assignment, priority and channel filters.
- Conversation view with chronological messages, clear delivery state and customer context.
- Visible control indicator: Remsy, human agent or system.
- Takeover, assign, resume, resolve and reopen actions with permission checks.
- Internal notes visually separated from customer messages.
- Agent view should clearly identify AI-generated suggestions versus sent replies.
- Mobile-first layout must remain usable on Android Chrome.

## Notifications and service levels

- Notify the assigned team when handoff is requested or an SLA threshold is approaching.
- Support quiet hours and tenant-configured notification channels.
- Avoid repeated alerts for the same unresolved event.
- SLA dashboards must distinguish business hours from elapsed time and show missing policy configuration.

## Acceptance tests

Before calling the inbox live, verify:
1. Inbound website-chat messages persist and appear only in the correct tenant.
2. Duplicate inbound events do not create duplicate messages.
3. Assistant sends are blocked immediately after human takeover, including already queued replies and streams paused mid-generation.
4. Human-owned conversations never receive automatic customer-facing assistant messages.
5. Only authorized agents can take over, assign or resume conversations.
6. Resume requires explicit action and records an audit event.
7. Internal notes never appear in customer-facing channel payloads.
8. Failed and ambiguous outbound sends are not falsely marked delivered or resent blindly.
9. Attachments cannot be accessed across tenants or by unauthenticated users.
10. Search, exports, notifications and analytics enforce tenant boundaries.
11. Provider disconnection, rate limits and webhook failures are visible and recoverable.
12. Desktop and Android Chrome workflows pass.

## Release gates

The initial inbox may be labelled **Live** only when the website-chat flow, durable storage, authorization, handoff concurrency, audit trail, tests, monitoring and deployed-environment checks all pass. Social/messaging channels must each have their own provider approval, credential, webhook, sandbox and acceptance gate.

## Database tenant-integrity constraint

The preparation-only migration defines a unique parent key on `conversations(id, business_id)` and composite foreign keys for both control-state and control-event rows. This is intended to make cross-business conversation references fail at the database boundary. Migration execution and an explicit negative test inserting a mismatched business/conversation pair are required before release; this source change alone is not proof that the deployed D1 schema enforces it.
