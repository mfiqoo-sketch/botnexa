# Remsy Courier Integration Contract

**Status:** Design specification only. No courier provider is connected or enabled by this document.

## Goal

Provide one consistent, tenant-safe shipment workflow across supported courier providers while allowing each provider to retain its own API, status vocabulary and operational limits.

## User workflow

1. A business configures a courier connection in its own workspace.
2. Remsy validates the connection using the provider's approved test/health endpoint where available.
3. The operator selects an order and reviews recipient, address, parcel and COD details.
4. Remsy validates required fields and displays a booking preview, including the selected courier and any available service/price estimate.
5. An authorized user confirms booking. Bulk actions require a preview and explicit confirmation.
6. The system stores the provider consignment reference and normalized shipment state.
7. Tracking updates arrive through a verified webhook or a bounded polling job.
8. Delivery exceptions, failed attempts and return-to-origin events appear in the business inbox for operator action.

## Provider adapter interface

Each provider adapter should implement a small, versioned contract:

- `validateCredentials(connection)`: validate the tenant's server-side connection without returning secrets.
- `getCapabilities(connection)`: report supported services, COD, label formats, booking, cancellation, tracking and webhook features.
- `quoteShipment(connection, shipment)`: return a quote only when the provider supports it; otherwise report unsupported.
- `createShipment(connection, shipment, idempotencyKey)`: create a consignment and return provider reference, label metadata and initial status.
- `getShipment(connection, providerReference)`: fetch current tracking state and events.
- `cancelShipment(connection, providerReference, idempotencyKey)`: cancel only where provider rules permit.
- `verifyWebhook(request, connection)`: verify signature/authentication before parsing or accepting events.
- `normalizeStatus(providerStatus)`: map provider vocabulary to the platform's stable status enum.

Adapters must not perform browser-side requests with private provider credentials.

## Canonical shipment record

Store at minimum:

- Tenant/business ID and internal shipment ID.
- Internal order ID (tenant-scoped).
- Provider key and provider connection ID.
- Provider consignment/reference ID.
- Recipient name and normalized phone; address snapshot required for the booking.
- Parcel count, weight and declared/COD amount when relevant.
- Normalized status, provider status, status timestamp and last successful sync timestamp.
- Idempotency key and booking outcome.
- Created/updated timestamps and actor/audit reference.

Avoid storing unnecessary personal information. Apply business-configured retention and deletion rules. Never place credentials or full payment-card data in shipment records or logs.

## Normalized status model

Use a stable internal enum such as:

- `draft`
- `booking_pending`
- `booked`
- `picked_up`
- `in_transit`
- `out_for_delivery`
- `delivered`
- `delivery_failed`
- `cancelled`
- `return_in_transit`
- `returned_to_origin`
- `unknown`

Preserve the provider's original status string separately for support and reconciliation. Unknown statuses must not be guessed into a successful delivery state.

## Reliability and duplicate prevention

- Require an idempotency key for every booking/cancellation attempt.
- Enforce a unique tenant/provider/idempotency-key constraint.
- A timeout after a booking request is an ambiguous outcome: query the provider by its reference or supported client reference before retrying.
- Do not blindly retry a non-idempotent create request.
- Use bounded exponential backoff with jitter for retryable network errors and provider 429/5xx responses.
- Respect provider rate limits and tenant-level quotas.
- Use a durable queue/outbox for asynchronous booking and tracking jobs, with dead-letter visibility and operator retry controls.
- Record each attempt and outcome without logging secrets or full addresses.

## Webhook safety

- Verify provider signatures, timestamps and replay windows before processing.
- Reject invalid signatures and oversized payloads.
- Deduplicate webhook events using provider event IDs or a stable event fingerprint.
- Resolve the shipment by provider connection and reference, then verify tenant ownership before applying updates.
- Make event processing idempotent and tolerate out-of-order events.
- Never trust a tenant ID supplied by the webhook body as authorization.
- If the provider offers no signed webhook, use authenticated polling rather than an unauthenticated public update endpoint.

## Address and phone handling

- Preserve the operator-entered address snapshot and store normalized components separately.
- Support Urdu and English input; do not silently invent missing house, street, city or postal details.
- Show uncertain address corrections to the operator for review.
- Validate Pakistani phone formats without assuming that every number is reachable.
- Require operator confirmation when a required courier field is missing or ambiguous.

## Bulk booking controls

- Show a per-order preview with validation errors before submission.
- Require explicit confirmation and permission checks.
- Apply bounded batch sizes, concurrency limits and per-tenant quotas.
- Return a result for every row: booked, rejected, retryable, or needs review.
- Never report the entire batch as successful when only some rows were booked.
- Support CSV import/export with schema validation, duplicate detection and a dry-run preview.

## Security and tenant isolation

- Store credentials only in server-side secret storage or an approved encrypted secret mechanism.
- Scope every connection to one tenant and restrict access to authorized owner/admin roles.
- Redact secrets from logs, error messages, support exports and analytics.
- Enforce tenant ownership in every read, write, queue job and webhook lookup.
- Add automated cross-tenant denial tests for connection access, shipment lookup, booking and webhook processing.
- Rotate/revoke credentials and disable a connection without deleting shipment audit history.

## UI and operator experience

- Connection state: not configured, needs verification, connected, degraded, disabled.
- Shipment state: draft, booking, booked, tracking, exception, delivered, returned.
- Show provider, consignment reference, last update time and source of the latest update.
- Provide clear manual fallback where API booking or tracking is unsupported.
- Keep irreversible actions behind confirmation and display partial failures clearly.
- Mobile-first order review and bulk-result screens are required.

## Provider onboarding checklist

For each courier, verify before implementation:

1. Official API documentation and permitted use.
2. Merchant eligibility and account approval requirements.
3. Sandbox/test credentials and test environment availability.
4. Booking, cancellation, label and tracking endpoints.
5. Authentication, signature, rate-limit and idempotency behavior.
6. COD, service zones, weight rules, pickup schedules and pricing semantics.
7. Webhook support or safe polling alternative.
8. Error codes, timeout behavior and reconciliation process.
9. Data protection, retention and contractual requirements.
10. Successful end-to-end sandbox and controlled live acceptance tests.

Do not assume a provider has a public API because its name or logo appears in a marketing video. Confirm access and terms directly with the provider.

## Release gates

A provider may be labelled **Live** only after:
- Official access and credentials are approved.
- Adapter contract and provider-specific mapping are implemented.
- Automated success, failure, timeout, duplicate, rate-limit and cross-tenant tests pass.
- Webhook authentication/replay protection or authenticated polling is verified.
- Sandbox booking and tracking are accepted.
- A controlled live shipment test is explicitly approved and verified.
- Monitoring, operator runbook, credential rotation and rollback are ready.

Until all applicable gates pass, label the connection **Planned**, **Prototype**, **Test mode**, or **Needs setup**.