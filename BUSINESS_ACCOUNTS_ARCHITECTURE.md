# BotNexa multi-business account architecture

## Purpose

Prepare BotNexa for multiple independent business customers, each with its own sign-in, business profile, customer conversations, and future subscription. This document is a design boundary, not an implemented authentication system or database migration.

## Current limitations (important)

The current `/admin` Worker dashboard still uses one global administrator login configured with `ADMIN_USERNAME` and `ADMIN_PASSWORD`, and its profile editor selects the first row in `businesses`. Account-session and membership-scoped API routes now exist in source (`/account/me`, `/account/logout`, `/account/businesses`, and `/account/businesses/:businessId/profile`), but they depend on the draft account tables and have not been deployed or enabled against production D1. The existing global admin UI is therefore still the only production dashboard.

A public `businessId` in a customer chat URL identifies which business profile the assistant may use. It is not proof that a visitor owns or may administer that business. Do not use it as an authorization credential.

Do not enable public registration, create additional business dashboards, or expose business-management endpoints until authenticated ownership and tenant isolation are implemented together.

## Target account model

Use these entities:

- `users`: one identity per account (stable ID, normalized unique email, password hash or external identity reference, verification/status timestamps).
- `businesses`: one record per business (existing table remains the business entity).
- `business_memberships`: joins users to businesses, with a constrained role such as `owner`, `admin`, or `staff`.
- `account_sessions`: server-validated sessions tied to a user, with expiry and revocation. Store only a SHA-256 hash of a high-entropy session token.
- `account_tokens`: one-time email-verification and password-reset token hashes with purpose, expiry and consumption timestamps.
- `business_profiles`: remains one profile per business.
- `conversations` and `messages`: remain tenant-scoped by `business_id`.

A user may eventually belong to more than one business. The first account-creation flow should create a user, a business, and its owner membership as one atomic operation.

## Authorization rules (must hold on every request)

1. Authenticate the session on every dashboard/API request; never trust a user ID, role, or owner ID supplied by the browser.
2. Resolve the requested business through `business_memberships` for the authenticated user.
3. Scope every profile, conversation, message, order, customer, inventory, and report query by the authorized `business_id`.
4. A public customer chat link may expose only the selected business's public assistant context. It must never grant access to its dashboard, customer records, conversation history, or profile editor.
5. Validate that a conversation belongs to the same business on every read/write. Prefer composite database constraints tying `(business_id, conversation_id)` together to prevent cross-tenant mismatches.
6. Enforce roles server-side. Only owners/admins may edit business settings; staff permissions should be deliberately limited.
7. Never return another business's records in list, search, export, error, or analytics responses.

## Authentication and account recovery

- Choose an email-verification and password-reset delivery method before implementing self-service registration. Do not launch accounts that cannot securely verify ownership or recover access.
- If passwords are used, store a strong salted password hash using a reviewed, supported password-hashing design; never store or log plaintext passwords.
- Use high-entropy, expiring, revocable sessions in HttpOnly, Secure, SameSite cookies. Rotate sessions after sign-in and privilege changes.
- Protect state-changing requests against CSRF, validate request origin, and rate-limit registration, login, verification, and password-reset endpoints.
- Keep secrets in Cloudflare secrets, never in GitHub files or browser JavaScript.
- Avoid revealing whether an email address has an account during recovery flows.

## Database migration plan

Do not run these changes on the live D1 database until the existing tables have been inspected and a backup/rollback plan is ready.

1. Inspect the deployed schema and confirm the existing base and business-profile tables.
2. Add `users`, `business_memberships`, and `sessions` with unique/index constraints and foreign keys.
3. Add composite tenant integrity constraints for conversations/messages. Because existing SQLite tables may need rebuilding to add composite foreign keys, write a tested migration that copies and verifies existing rows before swapping tables.
4. Assign the current business to a verified owner account only after an account identity is securely established. Do not guess an email or seed a default password.
5. Keep existing customer chat URLs working during migration.
6. Verify row counts, foreign-key checks, indexes, and rollback before deploying the Worker that requires the new schema.

## Implementation status and safe sequence

1. **Account security foundation — source implemented:** password hashing, session authentication/revocation, one-time token issue/consumption, email verification, password reset, and membership authorization helpers are present and tested.
2. **Limited account APIs — source implemented, not production-enabled:** `/account/me`, `/account/logout`, `/account/businesses`, and `/account/businesses/:businessId/profile` authenticate sessions and scope business access through memberships. Profile writes are owner/admin only and same-origin protected.
3. **Email delivery and edge protection — pending:** select and configure an email provider for verification and password recovery; activate edge rate limits for login, registration, resend and recovery before exposing those flows.
4. **Production account foundation — pending:** inspect existing D1, backup and review rollback; apply the draft account migration only after explicit release approval.
5. **Safe ownership migration — pending:** establish a verified owner identity for the existing business; do not guess an email or seed a default password. Preserve the existing global admin path until migration is verified.
6. **Registration/login UI and routes — pending:** enable only after email delivery, rate limits, abuse controls and production schema are ready.
7. **Customer management — pending:** add tenant-scoped customer/conversation views and export/delete controls.
8. **Plans and payments:** add subscription status only after selecting a legitimate payment provider. BotNexa itself must not claim to hold or transfer customer funds.

## Release gates

Do not call multi-business support complete until all are true:

- Two separate test users can create/manage separate businesses.
- User A cannot read, edit, enumerate, or export User B's business data by changing IDs or URLs.
- A user without membership receives a denial for every private business endpoint.
- Public chat links cannot access private dashboard data.
- Session expiry, logout/revocation, CSRF, login throttling, and account recovery are tested.
- Existing customer chat links and saved conversations still work after migration.
- D1 migration and Worker deployment are separately verified.

## Account authentication release contract

`ACCOUNT_AUTH_RELEASE_CONTRACT.md` tracks the account helpers and source-level routes already implemented, the remaining email-provider and rate-limit gates, and the steps required before production activation. Source code being present does not mean the account schema or Worker is deployed.

## Prepared account database foundation

The additive draft migration `account-foundation-migration.sql` defines:

- users with a unique normalized email, password-hash field, account status, and verification timestamp;
- business memberships with unique user/business pairs and constrained owner/admin/staff roles;
- server-side sessions storing only a SHA-256 token hash, expiry, revocation, and last-seen timestamps;
- one-time email-verification and password-reset token hashes with purpose, expiry, and consumption timestamps.

The migration creates no users, assigns no existing business owner, and does not enable registration. Its schema constraints are covered by `tests/validate_account_schema.py`.

**Do not apply this migration to production yet.** The Worker still uses the global administrator login. Before the migration is deployed, BotNexa must have the complete account authentication flow, a selected email delivery provider for verification and recovery, rate limiting, membership-authorized dashboard endpoints, and a reviewed migration/rollback plan.

## Current status

Architecture and an additive account-schema draft are prepared. No account tables have been applied to production D1, no registration endpoints or user credentials exist, and no Cloudflare deployment has been performed.

## AI Studio persistence schema — prepared, not deployed

The additive draft migration `ai-studio-migration.sql` defines:

- `ai_clones`: assistant identity, business association, creator membership, website label/URL, draft/active/archived state, and timestamps.
- `ai_knowledge_sources`: bounded manual/text/Markdown knowledge content linked to one clone and business.
- Composite foreign keys ensure the creator is a member of the same business and every knowledge record belongs to the same business/clone pair. Clone deletion cascades to its knowledge records.
- `tests/validate_account_schema.py` loads the migration after the account foundation and tests the tenant-boundary constraints and input limits.

This is preparation only. Do not apply it to production D1 until account authentication and verified ownership are released, migration backup/rollback is reviewed, and tenant-isolation tests pass. No cloud AI Studio endpoints are active; the current UI still saves drafts only in browser storage.


## AI Studio cloud API contract — implementation target

The AI Studio API must be implemented only after account sessions, verified business ownership, the account/AI migrations, and same-origin deployment are released. These routes are a design contract, not currently active endpoints.

### Route shape

- `GET /account/businesses/:businessId/ai-clones` — list up to 30 assistants for the authorized business, ordered by most recently updated.
- `POST /account/businesses/:businessId/ai-clones` — create one draft assistant and its optional initial knowledge sources in a single D1 batch.
- `GET /account/businesses/:businessId/ai-clones/:cloneId` — read one assistant and its knowledge sources.
- `PUT /account/businesses/:businessId/ai-clones/:cloneId` — update assistant metadata and explicitly supplied knowledge records. Omitted knowledge must remain unchanged; an explicit empty array may clear sources.
- `DELETE /account/businesses/:businessId/ai-clones/:cloneId` — delete the assistant; database cascade removes its knowledge sources.

### Security and tenant rules

- Require a valid, active, email-verified account session for every route.
- Resolve access using the authenticated session plus `business_memberships`; never accept a creator/user ID from request JSON.
- Derive `created_by_user_id` from the authenticated user on creation. Scope every clone and knowledge query by both `business_id` and `clone_id`.
- Use exact same-origin checks for every write; reject cross-origin requests and unsupported methods.
- Return a generic access-denied response for absent membership or cross-business IDs so the endpoint does not disclose another tenant's records.
- Enforce a maximum of 30 assistants per business, assistant name 1–80 characters, website name up to 120, URL up to 300, and each knowledge source up to 30,000 characters. Limit source types to `manual`, `text`, and `markdown`; cap source count and total request bytes at the API layer.
- Validate all fields server-side, reject duplicate/unknown JSON keys where practical, and use parameterized D1 statements. Create/update metadata and knowledge sources atomically.
- Responses must be `Cache-Control: no-store`. Do not expose internal SQL errors or session tokens.

### Data and rollout rules

- Keep the existing local AI Studio and JSON backup/import available until authenticated cloud sync is proven. Cloud import must be an explicit user action; never silently overwrite local drafts.
- When cloud sync is released, provide a visible sync status and conflict handling. Do not label a local draft as cloud-saved.
- Apply the account, AI Studio and business-operations migrations only after a D1 backup, schema inspection, rollback rehearsal and explicit release approval. Verify the migration separately from Worker deployment.
- Add route tests for unauthenticated access, missing membership, cross-business clone/source IDs, invalid fields, request-size limits, per-business assistant caps, atomic writes, cache headers and delete cascade. Add two-user integration tests proving neither user can enumerate or mutate the other's assistants.
- No public widget or live assistant provisioning is implied by these private dashboard routes. Widget IDs, domain allowlists, public chat endpoints and abuse limits remain a separate release phase.

