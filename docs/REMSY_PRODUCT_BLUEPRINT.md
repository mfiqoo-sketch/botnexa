# Remsy AI — Product Blueprint

**Product:** Remsy AI, a website-connected AI business operator  
**Release approach:** free-first prototype → controlled pilot → paid scale  
**Status:** planning baseline; features are not complete until implemented and tested.

## Product promise

A business connects its website and approved business systems. Remsy builds a reviewed business knowledge base, assists visitors, captures requests, coordinates approved workflows, and reports measurable outcomes from connected source data.

Remsy is not just a chat widget. The product is a multi-tenant operating layer for customer conversations and routine business workflows.

## Product principles

1. **Free-first, not free-at-any-cost.** Prefer open standards, free tiers, self-hostable components, and low-cost models. Never promise unlimited free inference or bypass provider limits.
2. **Truthful capability states.** Clearly distinguish demo data, connected data, AI suggestions, pending approvals, and completed actions.
3. **Business-owner control.** Every tenant controls data sources, channels, automations, allowed actions, escalation rules, retention, and spending limits.
4. **Human approval for consequential actions.** Payments, refunds, cancellations, price changes, outbound calls/messages, and irreversible changes require configured authorization or explicit confirmation.
5. **Privacy and tenant isolation by design.** No cross-tenant retrieval, shared conversation memory, or accidental data exposure.
6. **Progressive integration.** Start with a public website and a copy/paste widget. Add commerce, calendars, messaging, and telephony through supported APIs and explicit authorization.
7. **Measurable value.** Attribute leads, bookings, and orders only to verified source records; do not invent revenue or conversion claims.

## User-facing areas

### 1. Public platform website
- Product overview, use cases, feature pages, pricing, FAQs, security and privacy pages.
- Interactive demo using clearly labelled sample data.
- Industry pages for restaurants, online stores, salons, professional services, and other supported sectors.
- Documentation, onboarding guide, status page, contact and support.
- Search-friendly localized pages; no guarantee of search rankings.

### 2. Super Admin
- Tenant/client directory and tenant lifecycle.
- Plans, trials, subscriptions, invoices, payments and renewals.
- Usage, provider cost, limits, abuse signals and platform health.
- Assistant configuration and publishing oversight.
- Support access with audit trail and least-privilege controls.
- Feature flags and controlled rollout.
- No access to tenant content by default; exceptional support access must be authorized and audited.

### 3. Business workspace
- Overview and daily business brief.
- Business profile, locations, opening hours, policies and contact details.
- Services, products, pricing and categories.
- Customers, leads, tags, consent and interaction history.
- Orders, order status and fulfilment.
- Bookings, appointments and availability.
- Inventory and stock status where connected.
- Finance summaries based on imported/connected records; not an accounting ledger unless separately built and audited.
- Projects, tasks and team assignments.
- File analysis and approved business documents.
- Settings, team members, roles, notification preferences and integrations.

### 4. Remsy AI Studio
- Business identity, tone, supported languages and escalation policy.
- Knowledge sources: public website pages, owner-provided FAQs, product/service catalogues, policies and documents.
- Source review, citations, freshness indicators and re-index controls.
- Model/provider selection, fallback policy and task routing.
- Preview conversations and test cases before publishing.
- Version history, publish/rollback and audit logs.
- Guardrails for unknown answers, sensitive topics and restricted actions.

### 5. Website connection and understanding
- Verify ownership before installing a production widget or accessing private APIs.
- Crawl only public pages allowed by site policy and configured scope; respect robots directives and rate limits.
- Extract page titles, descriptions, product/service details, FAQs, contact details and public policies.
- Detect duplicate, stale, conflicting or missing information.
- Ask the owner to approve extracted facts before they become trusted business knowledge.
- Re-scan on demand or on a controlled schedule.
- Provide a lightweight script/widget and a clear installation test.
- Do not infer a visitor's precise location or identity without consent and a supported signal.

### 6. Visitor experience
- Website chat widget with accessible mobile-first UI.
- Optional voice conversation where browser/device and provider support it.
- Language detection and multilingual responses.
- Product/service discovery, comparisons based on approved data, FAQs and guided forms.
- Lead capture with clear consent and privacy notice.
- Human handoff with conversation context.
- Visitor-initiated contact requests; proactive outreach only where lawful, consented, and supported by the channel.
- No unsolicited calls or messages based on hidden tracking.

### 7. Unified inbox and customer context
- Conversations from enabled channels in one queue.
- Search, assignment, tags, priority, status and internal notes.
- Customer timeline and order/booking context with role-based access.
- AI summaries and suggested replies, visibly labelled as AI-generated.
- Human takeover and return-to-AI controls.
- Export and retention controls.

### 8. Actions and integrations
- Start with safe, reversible actions: create a lead, draft an order, request a booking, prepare a support ticket.
- Connect supported commerce, booking, CRM, email and messaging systems through official APIs and OAuth/API credentials.
- Confirm stock, prices, availability and order state from the source system before stating them as facts.
- Require approval for configured high-impact actions.
- Idempotency, retries, webhook signature validation, audit trail and failure queue.
- Customer notifications only through connected, consented channels.
- Telephony and outbound calls are later-phase integrations subject to provider, legal, consent and cost requirements.

### 9. Automation builder
- Trigger → conditions → actions → approval → result.
- Templates: new lead, order received, booking reminder, unresolved question, low stock alert, human handoff.
- Per-workflow permissions, rate limits, quiet hours and test mode.
- Run history, failures, retries and pause/rollback controls.

### 10. Business intelligence
- Visitors and conversations where analytics consent and platform signals permit.
- Leads, bookings, orders, conversion and response time.
- AI resolution vs human handoff.
- Customer satisfaction feedback.
- Revenue only from verified connected sales records.
- Date range, source attribution, export and data-quality warnings.
- Cost per conversation, per tenant and per provider/model.

## AI architecture: free-first and provider-neutral

Use a server-side provider adapter rather than hard-coding one vendor. Candidate routes:
- Cloudflare Workers AI where current free-tier limits and model availability fit.
- OpenRouter free models for development experiments, subject to model availability and rate limits.
- Optional customer-supplied API keys (BYOK) for paid/high-volume use.
- Additional providers only after security, terms, latency, quality and cost evaluation.

The router should select a model by task, language, quality requirement, latency, availability, tenant policy and budget. It should support timeouts, bounded retries, circuit breakers, fallback, usage accounting and safe failure messages.

Never expose provider secrets in browser code. Enforce per-tenant quotas and global spend ceilings. Embeddings and retrieval should use the same tenant boundaries as source documents. Keep conversation context scoped and retention-configurable.

## Core data boundaries

Every business-owned record must carry a tenant identifier and be authorized on the server. This includes users, assistants, sources, chunks/embeddings, conversations, messages, leads, customers, orders, bookings, workflows, integrations, usage and audit events.

Cross-tenant tests are release blockers. Validate webhook signatures, origins/domains, user roles, object ownership, input size and rate limits. Encrypt secrets and sensitive fields where appropriate. Provide data export and deletion workflows.

## Delivery roadmap

### Phase 0 — Foundation and visual agreement
- Preserve current repository and data.
- Confirm final company/platform brand separately from the Remsy assistant name.
- Apply the supplied mobile reference images first; apply desktop references when received.
- Confirm all previously requested modules and navigation.
- Keep demo content visibly labelled.

### Phase 1 — Honest interactive demo
- Splash and responsive workspace.
- Business website connection walkthrough.
- Sample website analysis review.
- Sample visitor conversation, inbox, lead, order and workflow.
- Demo analytics with sample-data labels.
- Accessibility, mobile/desktop layout and browser checks.

### Phase 2 — Real pilot foundation
- Authentication, tenant provisioning and role checks.
- Business profile and knowledge source CRUD.
- Server-side AI provider adapter and per-tenant quotas.
- Website crawler for approved public pages with crawl limits.
- Grounded chat with source references and unknown-answer fallback.
- Human handoff and audit trail.

### Phase 3 — First useful business workflows
- One commerce or order integration and one booking integration.
- Draft/approval/execute pattern.
- Email notifications through a verified sender.
- Usage, cost and outcome reporting from source records.
- Pilot with a small number of consenting businesses.

### Phase 4 — Expansion
- More commerce, CRM, calendar and messaging integrations.
- Voice and telephony where lawful and affordable.
- Automation templates and workflow builder.
- More languages, regions, currencies and time zones.
- Public plans, billing, subscription lifecycle and support operations.

## Definition of done

A feature is complete only when:
- Its happy path and failure paths are tested.
- Tenant isolation and authorization are tested.
- UI states distinguish demo, pending, success and failure.
- Data is sourced and attributable.
- Costs and provider limits are understood.
- Mobile and desktop layouts are checked.
- Documentation and user-facing claims match the real capability.

## Current honest status

The current PR contains an interactive HTML prototype with sample metrics and simulated actions. It does **not** yet connect to live website crawling, production AI, messaging, telephony, commerce, bookings or real sales analytics. The visual-preview workflow and validation workflow are separate checks; a successful preview is not a production deployment.
