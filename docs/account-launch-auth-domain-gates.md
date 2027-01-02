# BotNexa account launch: domain, session and release gates

Status: engineering preparation only. This document does not enable public registration, apply the account migration, buy a domain, or configure an email provider.

## 1. Current verified architecture

- Public website currently runs at `https://mfiqoo-sketch.github.io/botnexa/`.
- Account API and the account AI Studio static asset are hosted at `https://botnexa-api.mfiqoo.workers.dev`.
- These are different sites (`github.io` and `workers.dev`), not merely different subdomains. Therefore the workspace must open the AI Studio page on the Worker origin; the page then calls relative `/account/*` endpoints with `credentials: "same-origin"`. Do not host this cookie-based account page on GitHub Pages or make its API calls relative to the Pages origin.
- Account session cookies are HttpOnly, Secure and currently `SameSite=Strict`.
- Worker CORS currently allows the GitHub Pages origin but does not enable credentialed cross-origin requests.
- The account-security module contains password hashing, session, verification-token, password-reset, membership and rate-limit helpers.
- Worker routes currently include `POST /account/login`, account session lookup, logout, business listing and business-profile access. Public registration, email-verification and password-recovery HTTP routes are not yet wired. All account routes remain behind the default-off release gate.
- `account-foundation-migration.sql` remains preparation-only and must not be applied to production until the complete release gates below pass.

## 2. Recommended production hostnames

Use one registrable domain for both the website and API, for example:

- Website: `https://botnexa.com`
- Account/API: `https://api.botnexa.com`

The exact domain is not selected or purchased yet. A responsible adult account holder must approve and manage any domain purchase and Cloudflare DNS changes.

Why this is needed:
- The current `github.io` to `workers.dev` arrangement is cross-site. Browser third-party-cookie restrictions can block account cookies even if CORS is changed.
- A website and API on subdomains of the same HTTPS domain are same-site. The API can issue a host-only HttpOnly cookie, and browser requests to the API can send it when the frontend uses credentialed fetch.
- Credentialed CORS must use the exact approved website origin and `Access-Control-Allow-Credentials: true`; wildcard origins are not allowed.
- The frontend must use `credentials: "include"` for account API calls. The server must continue validating Origin on state-changing requests and must not rely on CORS as its only CSRF defence.

Do not try to solve production authentication by simply changing the cookie to `SameSite=None` on the existing unrelated domains. Third-party-cookie blocking makes that unreliable.

## 3. Work required after the domain is approved

1. Attach the approved website hostname to GitHub Pages and route the API hostname to the Cloudflare Worker.
2. Verify HTTPS, DNS, exact origins, credentialed CORS and cookie delivery on Android Chrome and desktop browsers.
3. Add public account HTTP routes using the existing security helpers:
   - registration with a pending account and owner membership;
   - login that only creates a session for active, verified accounts;
   - one-time email verification and safe resend;
   - password-reset request and one-time password update;
   - logout and authenticated account/business endpoints.
4. Configure and verify an email delivery provider and sender domain before sending verification or recovery messages. Do not expose raw tokens in URLs, logs or public API responses except through the intended email delivery.
5. Add the account UI and connect the workspace profile to authenticated cloud storage; remove the misleading local-only save path only when the cloud flow is ready.
6. Add tests for route behavior, CORS/cookie behavior, CSRF, enumeration resistance, rate limits, one-time token reuse, tenant isolation, role checks and migration rollback.
7. Review the migration against the live production schema, take a backup, prepare rollback, then apply it only as part of the reviewed release.
8. Run end-to-end tests with separate test accounts and businesses before opening registration.

## 4. Release blockers

- No approved custom domain yet.
- Email provider and verified sender domain are not configured.
- Registration/login/verification/recovery HTTP routes and UI are not complete.
- Account migration has not been approved for production.
- Browser session and tenant-isolation end-to-end tests are not complete.

## 5. Safety and operational rules

- Never log passwords, raw session tokens, verification tokens or reset tokens.
- Never return account-existence details from login, resend or password-reset public responses.
- Keep all tenant data queries scoped by authenticated user membership and the requested business.
- Do not claim a payment is processed or held by BotNexa. Real payment handling requires a separate legitimate provider integration.
- No domain purchase, paid provider activation, or production migration without explicit project-owner approval.
