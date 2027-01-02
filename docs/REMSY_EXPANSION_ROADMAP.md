# Remsy Expansion Roadmap

**Platform:** BOTNEXA  
**Customer-facing assistant:** Remsy  
**Status:** Product scope and phased planning; not a claim that these integrations or capabilities are live.

## Product direction

Remsy should grow from a business AI assistant into a dependable business-operations platform. The product advantage should come from useful workflows that reduce repetitive work, improve customer response, and connect business systems—not from an unchecked feature count.

Build every capability as an optional, tenant-isolated module. Keep the core assistant usable for a small business, while allowing larger businesses to enable more advanced workflows.

## Proposed capability map

### 1. Customer conversations and support
- Unified inbox for website chat and, where official provider access is configured, WhatsApp Business, Instagram and Facebook messaging.
- Conversation assignment, team notes, tags, priority, SLA timers and searchable history.
- Human handoff with clear takeover/resume controls; Remsy must not continue replying over an operator.
- Customer intent detection, suggested replies, FAQ answers and conversation summaries.
- Customer consent, opt-out and channel-specific messaging rules.

### 2. Orders, sales and commerce
- Order capture from chat, website forms and connected commerce platforms.
- Order confirmation, status updates, cancellation and return-request workflows.
- Product catalogue, variants, availability, price lists and quote generation.
- Abandoned enquiry/cart follow-up only where consent and provider rules allow it.
- Invoice and payment-status visibility; payment collection only through supported, approved gateways.
- Customer order verification workflow: optional automated voice call/IVR confirmation with clear keypad choices, followed by an approved WhatsApp confirmation where the customer has opted in.
- Customer risk/history view for staff: prior delivered orders, cancellations, returns-to-origin and disputed/fraud-flagged orders. Use explainable signals and human review; never label a customer fraudulent solely from an automated score.
- Order-risk rules for duplicate orders, inconsistent contact/address details and unusual patterns, with configurable review/confirmation queues.
- Sales, returns, costs and net-profit reporting so gross sales are not presented as profit.

### 3. Courier and dispatch operations
- Address validation and normalization, including Pakistan-specific address formats and Urdu/English input.
- Delivery-zone checks, shipping estimates and courier selection suggestions.
- Booking, label/consignment generation, tracking events, delivery-failure handling and return-to-origin workflows.
- Bulk booking, bulk status refresh and shipment reconciliation.
- Provider adapter architecture for Pakistani couriers (for example, integrations such as M&P and other providers after API/access verification).
- Courier performance comparison by city/area using actual shipment denominators and date ranges: delivery success, delay, cancellation, return-to-origin and complaint rates. Show sample size and data freshness; do not rank providers from tiny samples.
- Expected-delivery monitoring against provider/service-level estimates, with delayed-shipment alerts and complaint drafts or submissions only through supported provider channels and explicit business approval.
- COD and courier settlement reconciliation: expected COD, collected amount, received settlement, fees, deductions and outstanding balance, with shipment-level drill-down and discrepancy flags.
- Parcel weight/dimension and billed-weight comparison, with surcharge detection and evidence capture; only automate disputes where provider process/API supports it.
- Official API integration is the preferred route. If a provider has no supported API, expose a clearly labelled manual/import workflow; never claim automated booking or tracking without a verified connection.
- Keep courier credentials server-side, encrypted where supported, and scoped to the tenant.

### 4. Appointments and field services
- Service catalogue, staff calendars, working hours, service areas and availability.
- Booking, rescheduling, cancellation, reminders and no-show follow-up.
- Optional deposits through supported payment providers.
- Dispatch/job assignment and job status for repair, installation and other field-service businesses.

### 5. Business workspace
- Tenant-scoped customers, leads, products/services, orders, inventory, finance, invoices and projects.
- Stock thresholds, low-stock alerts, purchase requests and supplier records.
- Customer timeline combining conversations, orders, appointments and support history.
- Role-based permissions, team activity log and exportable business reports.
- Import/export with validation, duplicate detection and reversible previews.

### 6. Automations and workflow builder
- Trigger/action workflows for new leads, order events, shipment updates, low stock, appointment reminders and support escalation.
- Conditions, delays, approval steps, retries, failure queues and execution history.
- Test mode and draft/publish/version/rollback lifecycle.
- Per-tenant quotas and safe defaults; no uncontrolled message or call loops.

### 7. Voice and calling
- Optional inbound voice assistant, outbound confirmation/reminder calls and call summaries.
- Human transfer and fallback when confidence is low or the customer asks for a person.
- Integrate only with a supported calling provider and lawful consent/recording settings.
- Treat robocalls as a separately gated capability; never enable bulk outbound calling by default. Use a configured provider, business-approved scripts, quiet-hour rules, rate limits, opt-out/suppression lists, call outcome logs and manual review for failures. Do not imply a call was placed unless provider delivery evidence confirms it.

### 8. Knowledge and AI quality
- Business knowledge from approved FAQs, documents, product/service data and public website pages.
- Draft, review, approve and publish knowledge changes; imports must not silently change live assistant answers.
- Source-aware answers, confidence thresholds, safe fallback and escalation when information is missing.
- Urdu script, Roman Urdu, English and mixed-language controls, with per-business defaults.
- Conversation evaluation, feedback review and regression tests for important business answers.
- Provider abstraction so Workers AI/open-weight or other eligible providers can be selected without exposing API keys to browsers. Paid providers remain optional, not mandatory.

### 9. Analytics and business insights
- Leads, response time, resolution, conversion, order, delivery and repeat-customer dashboards.
- Funnel and cohort views where sufficient data exists.
- AI-generated summaries and anomaly explanations grounded in tenant data.
- Clearly distinguish measured values from estimates; show data freshness and missing-data warnings.
- Profitability view that separates gross sales, refunds/returns, product cost, shipping, courier deductions and other recorded expenses; disclose excluded or unknown costs.
- Courier/area analytics with return and delay rates, shipment counts and comparable date ranges.

### 10. Integrations and developer platform
- Tenant-scoped integration catalogue, connection health and permission review.
- Webhooks, API keys with scoped permissions, event logs and retry controls.
- Provider adapters for couriers, commerce, calendars, payments, messaging and accounting.
- Sandbox/test credentials and connection tests before activation.
- Never scrape or automate third-party sites in ways that bypass access controls or provider terms.

### 11. Trust, security and administration
- Strict tenant isolation across records, files, conversations, integrations and analytics.
- Least-privilege roles, session protection, audit trails and configurable retention.
- Export and deletion workflows with confirmation and audit evidence.
- Rate limits, abuse detection, request-size limits, secrets isolation and secure webhook verification.
- Feature flags default off for capabilities that need credentials, legal review or runtime acceptance.
- Admin health dashboard for provider status, queue failures, usage, limits and incidents.

### 12. Industry starter packs
- Retail/e-commerce: catalogue, orders, inventory, courier and returns.
- Restaurants: menu, table/enquiry handling, order status and delivery integrations.
- Salons/clinics: services, staff schedules, appointments and reminders (without making clinical decisions).
- Repair/installation: service requests, job dispatch, technician schedules, parts and completion reports.
- Each pack is a configurable template, not a separate product or a source of cross-tenant data.

## Delivery sequence

### Phase A — reliable foundation
- Stabilize identity, tenant isolation, authentication and workspace persistence.
- Complete AI Studio draft/publish lifecycle, knowledge safety and website-import security gates.
- Establish provider adapter contracts, audit logging, rate limits and integration connection records.
- Keep all external actions behind disabled-by-default feature flags until independently verified.

### Phase B — customer and business workflows
- Build unified inbox foundations, customer timeline, lead management and human handoff.
- Connect core business records to the assistant through tenant-scoped APIs.
- Add appointment and order workflows with explicit draft/confirm states.

### Phase C — logistics and communication integrations
- Add courier adapter framework, then integrate providers only after API documentation, credentials, sandbox and real test acceptance are available.
- Add messaging and calling providers with consent, opt-out, delivery receipts and operator controls.
- Add order-risk review, courier settlement/weight reconciliation and city-level courier analytics after reliable shipment data is available.
- Add bulk operations with preview, limits and per-item result reporting.

### Phase D — automation and intelligence
- Release workflow builder with test mode, approval gates, retries and rollback.
- Add analytics, quality evaluation, operational recommendations and industry starter packs.

### Phase E — scale and ecosystem
- Add advanced permissions, API/webhook marketplace, multi-location support, partner integrations and enterprise controls.
- Add billing/usage metering only after costs, quotas and provider terms are understood.

## Product rules

1. Build customer value and reliability before adding complexity.
2. Every module is tenant-isolated and opt-in.
3. Never represent a mock, demo, local-only flow or queued action as a live integration.
4. No provider integration is considered complete until credentials, sandbox tests, error handling, rate limits and a real acceptance test are verified.
5. Keep sensitive provider secrets on the server; never return them to browser code.
6. External messages, calls, payments, bookings and shipments require explicit user/business action and provider-compliant consent.
7. Design for mobile-first use, especially Android Chrome, without making desktop workflows second-class.
8. Keep the base product useful and affordable; advanced modules can be separately metered or packaged when operating costs justify it.
9. Do not promise unlimited free AI usage. Prefer free-first infrastructure while exposing clear usage limits and provider costs.
10. Measure success by response quality, time saved, completed workflows, reliability and customer retention—not by feature count alone.
11. Risk scores, customer flags and courier comparisons must show their evidence, data coverage and limitations; keep consequential decisions reviewable by a human.

## Acceptance standard

A capability may be labelled **Live** only when:
- Its backend path and tenant authorization are implemented.
- Automated tests cover success, failure, authorization and cross-tenant denial.
- Provider sandbox or equivalent integration tests pass where applicable.
- Mobile and desktop UI flows are checked.
- Monitoring, limits, rollback and operator documentation exist.
- The deployed environment is verified independently from local mocks and CI.

Until then, label it **Planned**, **Prototype**, **Mocked**, or **In verification** as appropriate.
