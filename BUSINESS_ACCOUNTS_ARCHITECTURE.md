# BotNexa multi-business account architecture

## Purpose

Prepare BotNexa for multiple independent business customers, each with its own sign-in, business profile, customer conversations, and future subscription. This document is a design boundary, not an implemented authentication system or database migration.

## Current limitations (important)

The current Worker has one global administrator login configured with `ADMIN_USERNAME` and `ADMIN_PASSWORD`. The dashboard selects the first row in `businesses`, and profile writes update that same first business. This is suitable only for the current single-admin prototype.

A public `businessId` in a customer chat URL identifies which business profile the assistant may use. It is not proof that a visitor owns or may administer that business. Do not use it as an authorization credential.

Do not enable public registration, create additional business dashboards, or expose business-management endpoints until authenticated ownership and tenant isolation are implemented together.

## Target account model

Use these entities:

- `users`: one identity per account (stable ID, normalized unique email, password hash or external identity reference, verification/status timestamps).
- `businesses`: one record per business (existing table remains the business entity).
- `business_memberships`: joins users to businesses, with a constrained role such as `owner`, `admin`, or `staff`.
- `sessions`: server-validated sessions tied to a user, with expiry and revocation. Store only a hash of a high-entropy session token.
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

## Safe implementation sequence

1. **Account foundation:** choose verification/email delivery and session design; add schema and tests.
2. **Single-business ownership:** migrate the existing admin safely to an owner membership; replace first-business queries with membership-authorized business selection.
3. **Tenant-safe dashboard APIs:** add business switching only for memberships the session owns; scope every operation.
4. **Registration and invitations:** enable only after verification, recovery, rate limiting, and abuse controls are ready.
5. **Customer management:** add tenant-scoped customer/conversation views and export/delete controls.
6. **Plans and payments:** add subscription status only after selecting a legitimate payment provider. BotNexa itself must not claim to hold or transfer customer funds.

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

`ACCOUNT_AUTH_RELEASE_CONTRACT.md` defines the future account endpoints, email-provider decision, token/session rules, tenant authorization, rate-limit gates, and release tests. It is planning documentation only; no account routes are enabled and no production D1 or Worker changes are made.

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
