# BotNexa account authentication release contract

## Status

Release contract and implementation status. The current global `/admin` login remains the only production dashboard sign-in. The account foundation schema is still a draft and has not been applied to production D1. Account and tenant-cloud routes exist in Worker source, but are protected by the `ACCOUNT_AUTH_ENABLED === "true"` release flag; when the flag is absent (the default configuration), every `/account/*` route returns 503 before touching D1. No deployment or production D1 migration is verified by this source review.

Implemented in source and covered by automated tests: password hashing, session creation/authentication/revocation, one-time token generation/hash/consumption/issuance, email verification, password reset with session revocation, and membership authorization. Worker routes include `POST /account/login`, `GET /account/me`, `POST /account/logout`, `GET /account/businesses`, `GET/PUT /account/businesses/:businessId/profile`, tenant-scoped Services APIs, and tenant-scoped AI Studio APIs. The login route validates same-origin JSON requests, bounds request size, applies the dual-subject login rate limit, returns generic credential failures, and issues the secure account session cookie only after successful authentication. It remains behind the default-off account release gate. All `/account/*` routes are guarded in source by the default-off `ACCOUNT_AUTH_ENABLED === "true"` release gate and return 503 before D1 access unless explicitly enabled. This does not establish that the current source revision is deployed.

## Decisions already encoded in reviewed helpers

- Passwords: PBKDF2-HMAC-SHA-256, 310,000 iterations, random 16-byte salt, 32-byte derived key; accepted password length 12–256 characters.
- Session tokens: 256 bits of cryptographic randomness; persist only SHA-256 token hashes.
- Session cookie: `bn_account`, Secure, HttpOnly, SameSite=Strict, Path=/; maximum supported lifetime seven days. Prefer an eight-hour initial session lifetime unless product requirements justify otherwise.
- A session is valid only when its database record is unrevoked, unexpired, no longer than seven days, and linked to an active user whose email is verified.
- Verification and recovery tokens: 256 bits of randomness; persist only SHA-256 hashes; one-time use.
- Email verification token lifetime: at most 24 hours.
- Password-reset token lifetime: at most one hour.
- Membership authorization must match the authenticated user ID, exact business ID, and server-selected allowed role.
- Application rate-limit subjects are HMAC-SHA-256 pseudonymized with a dedicated `ACCOUNT_RATE_LIMIT_SECRET` (minimum 32 characters); never reuse `OPENROUTER_API_KEY`. Rotate this secret only with a planned rate-limit bucket reset.

## Email delivery decision: provider candidate identified; activation blocked

**Brevo is the current no-cost candidate for a later adult-managed setup, not an activated integration or final provider selection.** Its published transactional-email free tier currently advertises up to 300 emails per day. Official documentation also says the sender address must be registered and verified, and domain authentication requires a domain the sender owns and controls. Free mailbox domains such as Gmail/Yahoo cannot be authenticated; unauthenticated senders may be filtered or rejected by major mailbox providers.

Official references checked on 2026-12-20:
- Transactional email and free-tier details: https://www.brevo.com/products/transactional-email/
- Sender creation and verification: https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email
- Domain authentication requirements: https://help.brevo.com/hc/en-us/articles/17286219877778-FAQs-About-domain-authentication-Brevo-code-DKIM-DMARC
- Domain authentication steps: https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC

**Current blocker:** BotNexa currently uses GitHub Pages and a workers.dev hostname; it does not yet have a custom sending domain. Do not attempt production email delivery from a free mailbox or an unowned platform hostname. No provider account has been created, no API key has been requested, and no email has been sent.

Before activation:
1. Obtain explicit approval for any custom-domain purchase after showing first-year and renewal costs.
2. Have the responsible adult/project account owner create and verify the provider account and sending domain.
3. Confirm current plan limits, sender verification, privacy terms, and service availability for the account owner.
4. Add the provider API key only as a Cloudflare Worker secret; never place it in GitHub or browser code.
5. Implement and test verification and password-reset email delivery before exposing the related public endpoints.

Until those steps and the remaining account-security release gates are complete, do not expose registration, verification, or password-reset endpoints.

## Endpoint status and remaining contract

All write endpoints must require JSON content type, strict request-size limits, exact same-origin validation, bounded field lengths, and rate limiting. Never trust a user ID, role, or business ID as proof of access.

| Source route | Current implementation | Production status |
|---|---|---|
| `GET /account/me` | Returns only authenticated user ID after session validation. | Source implemented and tested behind default-off gate; deployment and production schema are unverified. |
| `POST /account/logout` | Revokes current D1 session and clears hardened cookie. | Source implemented and tested behind default-off gate; deployment and production schema are unverified. |
| `GET /account/businesses` | Lists only active businesses linked to the authenticated user. | Source implemented and tested behind default-off gate; deployment and production schema are unverified. |
| `GET /account/businesses/:businessId/profile` | Reads a profile only after exact membership authorization. | Source implemented and tested behind default-off gate; deployment and production schema are unverified. |
| `PUT /account/businesses/:businessId/profile` | Owner/admin only; same-origin, bounded JSON; updates only the authorized active business. | Source implemented and tested behind default-off gate; deployment and production schema are unverified. |

The following self-service flows are not yet exposed as Worker routes, except login which is already present in source:

| Endpoint | Intended behavior | Release condition |
|---|---|---|
| `POST /account/register` | Validate and normalize email; hash password; create pending user, initial business, owner membership, and verification-token hash atomically; send verification email. | Email provider, rate limits, schema migration, abuse controls, and tenant tests ready. |
| `POST /account/login` | Verify password; refuse pending/disabled/unverified users; create hashed server-side session and set hardened cookie. | Source implemented and regression-tested behind default-off gate; production schema deployment, rate-limit secret configuration, and deployed end-to-end validation remain outstanding. |
| `POST /account/verify-email` | Validate purpose, expiry and unused token; activate the account and consume the token transactionally. | Email delivery and production schema ready. |
| `POST /account/request-password-reset` | Return the same public response whether or not the email exists; send a time-limited reset link only for eligible accounts. | Email delivery, abuse throttling and enumeration-safe tests ready. |
| `POST /account/reset-password` | Validate and consume reset token; replace password hash and revoke all existing sessions. | Recovery flow and production schema ready. |

## Required implementation safeguards

- Use D1 batch/transaction semantics for related account creation and token/session changes. A partially created user/business/membership must not be left behind.
- Consume one-time tokens with conditional database updates that check token hash, purpose, expiry, and unused state. Email verification and password reset helpers use D1 batches; reset also revokes all sessions for that account.
- For per-IP application limits, read only Cloudflare's `CF-Connecting-IP` header; never trust a client-supplied `X-Forwarded-For` fallback. If the trusted header is unavailable, fail closed for that IP limit.
- Login, registration, verification resend, and password-reset requests need edge rate limiting before public exposure. The source includes an atomic fixed-window D1 limiter for email/IP subjects and a `checkAccountRateLimit` wrapper that denies on invalid input or D1/crypto errors. `POST /account/login` currently uses the dual-subject `checkAccountRequestRateLimit` guard for normalized email and Cloudflare's trusted client IP. Registration, email verification, verification resend, and password-reset routes are not yet exposed and must each receive appropriate rate-limit coverage before release. Configure a dedicated `ACCOUNT_RATE_LIMIT_SECRET` in Cloudflare and verify the limits against the reviewed account schema before enabling account services. A bounded expired-bucket cleanup helper is prepared for a future scheduled task; it is not scheduled or invoked automatically. The prepared Cloudflare guide is not active and may require a custom Worker hostname and an eligible plan.
- Use generic login/recovery errors; never reveal whether an email is registered.
- On password reset, revoke every existing session for that user. On logout, revoke the current session server-side before clearing its cookie.
- Authenticate every private request and resolve business access through `business_memberships`. Scope every query by the authorized business ID.
- Keep the existing `/admin` global admin path working until a separately reviewed ownership migration safely replaces it.
- Do not migrate the live D1 database or deploy account endpoints until schema inspection, backup/rollback, tests, and explicit release approval are complete.

## Minimum release tests

1. New account remains pending until its verification token is successfully consumed.
2. Verification and reset tokens fail for wrong purpose, expired time, future creation time, malformed timestamps, or prior consumption.
3. Concurrent attempts to consume one token result in no more than one success.
4. Login rejects wrong password, pending user, unverified user, disabled user, and malformed input.
5. Session rejects expired, revoked, future-dated, over-seven-day, unverified, or disabled records.
6. Logout revokes the database session and clears the cookie.
7. Password reset changes the hash and revokes all prior sessions.
8. User A cannot read or modify User B's business by changing URL IDs, request fields, or conversation IDs.
9. Rate limits and generic recovery responses prevent simple account enumeration and brute-force attempts.
10. Existing public customer chat links continue to work.

## Current boundary

This file records source-level account helper/route implementation and the remaining release gates. It does not send email, create users through a public registration route, apply production D1 migrations, activate rate limiting, or deploy Cloudflare Worker code. A passing local/CI test is not evidence of a live deployment.


## Route audit addendum — 2026-12-29

- Re-reviewed the Worker login route and account-security helpers. The only public self-service account route currently exposed in source is `POST /account/login`; it remains protected by the default-off `ACCOUNT_AUTH_ENABLED` gate.
- Login requires an exact same-origin Origin header, JSON content type, an 8 KiB bounded body, normalized conventional email, and a 12–256 character password. It requires the dedicated rate-limit secret and D1 binding, then applies independent normalized-email and trusted `CF-Connecting-IP` buckets before credential verification. Missing trusted IP or limiter configuration fails closed.
- Credential failures return the same generic 401 message for unknown, pending, disabled, unverified, or incorrect-password accounts. A hardened session cookie is issued only after active verified credentials and session creation succeed.
- Registration, verification, resend, and password-reset helpers are present and tested, but their HTTP routes remain intentionally unexposed. Email delivery remains unconfigured. Do not expose these routes until provider/domain approval, migration and rollback review, rate-limit configuration, abuse controls, and explicit release authorization are complete.
- Exact audited code head: `321541fb9416ddda1f9f4efc4f8c72c0fe9992a1`; validation #1633 and visual preview #317 both succeeded for that exact head. These are CI and static-preview results, not a deployed Worker/API test.
- No D1 migration, secret change, account gate enablement, email send, Preview deployment, production deployment, merge, or public URL switch occurred.


## Existing-business ownership migration preflight — mandatory

The current production model creates businesses through the global Admin path and does not establish an authenticated user owner for every existing business. The account foundation migration adds membership tables but intentionally does not infer or assign ownership.

Before any account migration is proposed for a live database:

1. Read-only inventory the actual D1 schema, migration history, business rows, admin/operator access model, and all business-scoped tables. Record the database identity and environment; never infer production state from repository SQL alone.
2. Produce an explicit owner-mapping manifest for every existing business. Each mapping must be confirmed by the authorized business owner through a separately approved process; do not map all existing businesses to the first account, repository owner, or a guessed email.
3. Detect and resolve orphaned businesses, duplicate owner claims, inactive businesses, deleted records, and any existing business ID referenced by conversations, messages, orders, customers, invoices, payments, or other tenant-scoped records.
4. Run a dry-run against a sanitized copy or isolated Preview D1 database. Verify exact membership cardinality, foreign keys, row counts, and that a user cannot access another business by changing any route or object identifier.
5. Prepare a timestamped backup/export and tested rollback procedure. Define the cutover and compatibility plan so the current global Admin login and existing customer chat links continue to work.
6. Only after the manifest, dry-run evidence, backup/rollback, owner acceptance and explicit release approval may a separately reviewed migration be applied. Keep `ACCOUNT_AUTH_ENABLED` off until post-migration verification passes.

No live ownership mapping or production database inspection has been performed as part of this source-only review. Existing businesses must remain under the current Admin access model until this process is completed.


## Legacy Admin route guard regression — 2026-12-29

The existing global Admin API remains the compatibility path for current businesses until verified ownership migration is complete. The Worker must authenticate the existing Admin session before dispatching any legacy business/profile/conversation handler. Regression coverage now iterates unauthenticated GET, POST, PUT and DELETE requests across profile, business-management and conversation endpoints, asserting HTTP 401 and zero D1 prepare/batch calls. Conversation and message reads/deletes must continue to scope by both business ID and conversation ID.

Test commit: `65c55ad8ee198227932af11e12b6a32e461f1885`. Validation #1638 succeeded for that test commit; its visual preview #322 was cancelled when a newer branch head superseded it. The latest documentation head `8d56b5514050b6d82fffe3b4423ab94077526daf` then passed validation #1640 and visual preview #324. These are source/PR checks only, not deployed verification.


## Latest account business-list regression (2026-12-29)

- Added a successful-session regression asserting that `GET /account/businesses` returns only active businesses joined through the authenticated user's membership, and binds the list query to that exact user ID.
- Test commit: `e4fc71ec9c422629614cdc38161a6952232848ac`.
- Validation #1643 succeeded. Visual preview #327 succeeded, including desktop and mobile capture and artifact upload.
- This is CI/preview evidence only. Account routes remain default-off unless separately configured; no production D1 migration, gate enablement, merge or deployment occurred.


## Source audit clarification — 2026-12-29

A fresh review of the current PR head confirms that the Worker source contains handlers for registration, email verification, verification resend, password-reset request, and password reset, in addition to login. These handlers are all behind the same default-off `ACCOUNT_AUTH_ENABLED` guard; when the flag is absent or not exactly `true`, requests return 503 before database access. Therefore the earlier sentence in the route-audit addendum saying that only login is exposed in source is inaccurate: login is the only route with a complete source-level login flow described in that earlier paragraph, but the email/recovery handlers are also present in source. None is live while the release gate is off.

The email handlers currently expect a Resend-compatible API endpoint and the `RESEND_API_KEY`, `ACCOUNT_EMAIL_FROM`, and HTTPS `PUBLIC_APP_URL` settings. This is an implementation choice in source, not proof of an activated provider account, verified sender/domain, configured Worker secrets, or successful delivery. The earlier Brevo paragraph remains a historical candidate note and should not be read as an active integration. Do not enable the account flag until provider selection, sender/domain verification, rate-limit secret, preview schema, end-to-end delivery, and the other release gates are verified.

This audit was source-only. No email was sent, no secret was read or changed, no D1 migration or data mutation was performed, and no deployment or merge occurred.
