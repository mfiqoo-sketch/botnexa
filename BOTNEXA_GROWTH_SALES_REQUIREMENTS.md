# BotNexa — International Growth, Sales & Client Operations Requirements

Status: approved development requirements; not a statement that these features are already implemented.

## Product and market direction
- BotNexa is a standalone AI-assistant service business. Do not use examples or assumptions from the owner's separate businesses.
- Serve Pakistan and international customers, with international-ready positioning and a primary focus on reaching suitable overseas markets.
- Make the public website responsive and usable on Android/mobile as well as desktop.

## Client and tenant operations
- My Clients: private BotNexa-admin client records. Use **Business Name** as the business identifier/label.
- Business Customers: separate customer records belonging to each client business.
- Keep BotNexa's own client data separate from each tenant's customer data.
- Enforce tenant isolation and role-based access on the server/API and database, not only in the UI.
- Client onboarding: create a separate business account, configure its assistant, connect its website, issue client-admin access, and isolate its data.
- AI Assistant Management: centrally manage each client's assistant, configuration, status, usage and support without exposing another tenant's data.

## Packages, billing and payments
- Package Manager: configurable package names, features, usage limits and prices.
- Support PKR and USD initially; design currency handling so additional currencies can be added. Store currency codes and amounts explicitly; do not silently convert or assume exchange rates.
- Support monthly and annual subscription terms, renewal dates, service status and billing history.
- Payment records: provider, currency, amount, invoice/transaction reference, status and timestamps.
- Invoices and receipts with clear client/business details, line items, currency, due date and payment status.
- Payment-provider integrations must be lawful, available to the business, and explicitly configured; do not expose private bank details publicly. Crypto is not a default payment method.

## Demo and trial lifecycle
- Provide a controlled demo/trial workflow with configurable durations such as 1, 2 or 3 days.
- Track demo start/end, tenant, plan, usage limits and status.
- Automatically expire or restrict a demo at its end, with a clear upgrade/conversion path. Do not begin paid billing without the customer's clear agreement and applicable payment setup.
- Allow admin-configured trial duration and package-specific demo limits.

## Lead discovery and sales pipeline
- Add Sales & Leads Management with lead source, business name, website, public contact channel, market/country, status, notes, owner and follow-up date.
- Pipeline stages: New Lead, Contacted, Interested, Demo Scheduled, Proposal Sent, Deal Won, Deal Lost.
- Support research workflows for Google Maps, LinkedIn, Instagram, Facebook, YouTube and other relevant channels.
- Store only appropriate business/public contact information and respect each platform's terms, privacy rules, anti-spam requirements and rate limits.
- Provide lead qualification, follow-up reminders, outreach templates, proposal support and sales history.
- Do not claim that leads are guaranteed or that the system can scrape, message, connect or contact people automatically unless an approved integration and user authorization actually support that action.

## Marketing and advertising
- Add campaign planning/support for suitable channels including Instagram, Facebook and YouTube, with campaign goals, target market, creative briefs, copy, budget planning, tracking links and performance records.
- Actual ad creation, publishing, spend or account actions require the owner's explicit approval and supported connected platform access.
- Provide international-ready website copy, value proposition, package comparison, demo CTA, trust information, onboarding and conversion flow.

## Demo and sales experience
- Public visitors can learn about BotNexa and try a safe live demo without seeing private admin/client records.
- Capture interested prospects through a contact/lead form and route them into the sales pipeline.
- Provide clear demo expiry messaging and a path to request a package or speak with the business.

## Security, privacy and validation
- Keep admin-only sales, client, billing and campaign data inaccessible to public visitors and client tenants.
- Use server-side authentication, authorization, validation, audit logging and tenant-scoped database queries.
- Test cross-tenant access denial, role permissions, demo expiry, conversion, currency display, invoices, lead pipeline, responsive Android layouts and regression behavior.
- Preserve existing APIs and features unless a reviewed change is required.
- Do not mark any feature complete until implementation, end-to-end tests and deployment checks have passed.