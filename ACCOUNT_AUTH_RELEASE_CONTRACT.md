# BotNexa account authentication release contract

## Status

Planning contract only. No account route is enabled by this document. The current global admin login remains the only dashboard sign-in.

The security helpers currently provide password hashing, opaque session and one-time token generation, token hashing, cookie construction/parsing, session-record validation, and membership checks. The account schema remains a draft and has not been applied to production D1.

## Decisions already encoded in reviewed helpers

- Passwords: PBKDF2-HMAC-SHA-256, 310,000 iterations, random 16-byte salt, 32-byte derived key; accepted password length 12–256 characters.
- Session tokens: 256 bits of cryptographic randomness; persist only SHA-256 token hashes.
- Session cookie: `bn_account`, Secure, HttpOnly, SameSite=Strict, Path=/; maximum supported lifetime seven days. Prefer an eight-hour initial session lifetime unless product requirements justify otherwise.
- A session is valid only when its database record is unrevoked, unexpired, no longer than seven days, and linked to an active user whose email is verified.
- Verification and recovery tokens: 256 bits of randomness; persist only SHA-256 hashes; one-time use.
- Email verification token lifetime: at most 24 hours.
- Password-reset token lifetime: at most one hour.
- Membership authorization must match the authenticated user ID, exact business ID, and server-selected allowed role.

## Email delivery decision: still required

Before self-service registration can be released, select and configure an email provider that supports both:
1. Verification messages with a one-time link.
2. Password-reset messages with a one-time link.

Do not accept a provider choice based only on a free-tier claim. Confirm sender/domain verification, delivery limits, API authentication, privacy terms, and whether the account can be operated from the project owner's region. Store provider credentials only as Cloudflare Worker secrets. Never place tokens, API keys, or passwords in GitHub or browser code.

Until this decision and delivery integration exist, do not expose registration, verification, or password-reset endpoints.

## Future endpoint contract

All write endpoints must require POST, JSON content type, a strict request-size limit, exact same-origin validation, bounded field lengths, and rate limiting. Never trust a user ID, role, or business ID as proof of access.

| Endpoint | Intended behavior | Release condition |
|---|---|---|
| `POST /api/account/register` | Validate and normalize email; hash password; create pending user, initial business, owner membership, and verification-token hash atomically; send verification email. | Email provider, rate limits, schema migration, abuse controls, and tenant tests ready. |
| `POST /api/account/login` | Verify password; refuse pending/disabled/unverified users; create hashed server-side session and set hardened cookie. | Account schema deployed and login throttling active. |
| `POST /api/account/logout` | Revoke the current session in D1 and clear the cookie. | Session lookup and revocation implemented. |
| `GET /api/account/me` | Return only safe account identity and businesses accessible through memberships. | Session and membership checks implemented. |
| `POST /api/account/verify-email` | Validate purpose, expiry and unused token; atomically consume it and activate the account. | Email delivery and atomic one-time token consumption tested. |
| `POST /api/account/request-password-reset` | Return the same public response whether or not the email exists; send a time-limited reset link only for eligible accounts. | Email delivery, abuse throttling and enumeration-safe tests ready. |
| `POST /api/account/reset-password` | Validate and atomically consume reset token; replace password hash; revoke all existing sessions. | Recovery flow and session-revocation tests ready. |

## Required implementation safeguards

- Use D1 batch/transaction semantics for related account creation and token/session changes. A partially created user/business/membership must not be left behind.
- Consume one-time tokens with a conditional database update that succeeds only if the token hash, purpose, expiry, and unused state all match. A token must not be reusable under concurrent requests.
- Login, registration, verification resend, and password-reset requests need edge rate limiting before public exposure. The prepared Cloudflare guide is not active and may require a custom Worker hostname and an eligible plan.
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

This file defines the release contract only. It does not add routes, send email, create users, change production D1, activate rate limiting, or deploy Cloudflare Worker code.
