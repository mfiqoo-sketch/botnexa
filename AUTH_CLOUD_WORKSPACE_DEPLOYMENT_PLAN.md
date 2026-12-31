# BotNexa account and cloud workspace activation plan

## Current deployment facts

- Public website: `https://mfiqoo-sketch.github.io/botnexa/`
- API Worker: `https://botnexa-api.mfiqoo.workers.dev`
- These are different registrable sites (`github.io` and `workers.dev`).
- Account session cookies are deliberately `Secure; HttpOnly; SameSite=Strict`.
- The present Worker CORS policy allows the GitHub Pages origin but does not enable credentialed cross-origin requests.
- The account source helpers are implemented and tested, but registration/login/recovery routes are not exposed and the account D1 migration is not applied.

## Why account login must not be enabled on the current hostnames

A browser session cookie created for the Worker host is not a reliable authenticated session for a frontend on a different site. With `SameSite=Strict`, cross-site fetches from GitHub Pages to the Worker will not send the cookie; browser third-party-cookie restrictions make weaker cross-site arrangements unreliable. In addition, the current exact same-origin helper compares the API request URL origin with the supplied Origin, which is not the GitHub Pages origin. Simply adding `credentials: include` or changing the cookie to `SameSite=None` would not solve the overall deployment, and would unnecessarily weaken the boundary.

## No-purchase same-origin staging option (newly verified)

Cloudflare Workers Static Assets can serve the BotNexa frontend and API from the **same existing Worker hostname**, without buying a domain:

- Existing hostname: `https://botnexa-api.mfiqoo.workers.dev`
- Configure a dedicated static asset directory (for example `./public`) in `wrangler.jsonc` with an `ASSETS` binding.
- Route API/admin/account requests through `worker.js`; forward frontend paths and files to `env.ASSETS.fetch(request)`.
- Serve the public app at the Worker origin, so browser requests to `/api/*` and account session cookies are same-origin. Keep cookies Secure, HttpOnly and SameSite=Strict; retain exact-origin checks and never enable wildcard or unnecessary credentialed CORS.
- Keep GitHub Pages available as a fallback during a staged migration. Update the Worker deployment smoke tests to verify the HTML app and its assets as well as API/D1 health before changing the primary public link.

Cloudflare's current documentation confirms that Workers Static Assets are configured alongside a Worker script and can be served through an assets binding. It also recommends custom domains or Workers routes for business-critical production workloads rather than relying on a `workers.dev` hostname. Therefore this is a **no-purchase staging/early-access path**, not a claim that a free Worker hostname is the final production hosting choice. Do not enable account registration or migrate production data merely by adding static assets; all existing email, rate-limit, schema, ownership, and tenant-CRUD release gates still apply.

Official Cloudflare references (checked 2026-12-21):
- https://developers.cloudflare.com/workers/static-assets/
- https://developers.cloudflare.com/workers/static-assets/binding/
- https://developers.cloudflare.com/workers/configuration/routing/workers-dev/

## Required hosting decision before cloud accounts

Choose a domain controlled by the project owner and place both front end and API under the same registrable domain, for example:

- Website: `https://<owned-domain>`
- API: `https://api.<owned-domain>`

These are examples only; no domain is assumed to be owned or purchased. An alternative is serving the API under a same-origin `/api/*` route. Do not purchase or register a domain without explicit approval and a clear first-year and renewal cost comparison.

With same-site hosting:
- Keep account cookies Secure, HttpOnly and SameSite=Strict.
- Set browser fetches to include credentials for the API subdomain.
- Configure exact credentialed CORS for the verified website origin only; never use wildcard origins.
- Replace hard-coded origin checks with a validated configured website origin and test all private writes for CSRF.
- Use a separate sending subdomain or authenticated sender domain for verification and recovery email.

## Release sequence

1. Decide and configure the project-owned website/API hostname. No purchase or DNS change without approval.
2. Configure an email sender with verified ownership and domain authentication (SPF/DKIM/DMARC). Brevo remains only a candidate; it is not connected.
3. Add provider key and a dedicated `ACCOUNT_RATE_LIMIT_SECRET` as Cloudflare Worker secrets. Never commit them to GitHub or browser code.
4. Implement and test Worker email delivery, registration, login, email verification, resend, password reset and logout routes. Rate-limit by trusted Cloudflare client IP and normalized email, fail closed on missing configuration, and keep public responses enumeration-safe.
5. Back up and inspect production D1, review rollback, then apply the additive account migration with explicit release approval.
6. Establish the current business owner through a verified account. Do not guess an email or seed a password.
7. After verified account ownership and membership are established, apply the reviewed `ai-studio-migration.sql` and business-operations migration with backup/rollback controls. Implement tenant-scoped CRUD APIs for services, customers, orders, inventory, finance, projects and AI Studio. Every read/write must derive business access from the authenticated membership, never a browser-supplied business ID alone. The AI Studio schema already exists as preparation-only and must not be applied or exposed before these gates pass.
8. Replace local-only workspace storage with authenticated cloud APIs, then run cross-tenant and existing-chat regression tests.
9. Build the external website widget only after public widget IDs, allowed-domain verification, rate limits and business-specific AI context are ready.

## Current safe boundary

The current workspace modules are functional local-first tools in the browser. They support create/edit/delete, local summaries and JSON backup where applicable. They are not multi-user cloud storage and should not be used for confidential customer or financial records. The production D1 schema for business operations is prepared and validated in CI only; it has not been applied. No registration, login, verification or password-reset endpoint is live.

## Same-origin static frontend implementation status — 2026-12-26

The no-purchase staging path is now implemented in the PR branch as a static-asset package, but is **not deployed or runtime-verified**:

- Wrangler's existing `assets.directory: ./public` and `ASSETS` binding serve the public app from the Worker hostname. Only `/api/*`, `/admin*`, and `/account/*` are configured Worker-first; normal page and asset requests are served by the static asset layer.
- `public/index.html` now contains the real relative root-to-landing redirect rather than redirecting visitors to GitHub Pages.
- `public/welcome.html` and `public/workspace.html` contain the actual app pages. Their API and admin links use same-origin relative paths; the staged landing page uses an empty API base.
- The public asset package includes the landing/workspace CSS, privacy page, manifest, service worker, voice helper, Remsy avatar, and icon. The staged service-worker cache was versioned and extended for workspace assets.
- `tests/static-hosting.test.mjs` now checks the same-origin package, required files, relative API/admin paths, and Wrangler route split.

Release constraints remain unchanged: GitHub Pages remains the existing public fallback; do not switch the primary public URL until preview browser testing is complete. Keep `bn_account` as `Secure; HttpOnly; SameSite=Strict`, keep `ACCOUNT_AUTH_ENABLED` default-off, and do not apply account migrations or enable account routes. No deployment, D1 migration, merge, or production change has been performed.

- Static asset security headers are now defined in `public/_headers` and covered by `tests/static-hosting.test.mjs`: MIME sniffing protection, frame denial, no-referrer, a restrictive Permissions Policy that still permits same-origin microphone use, same-origin resource policy, and noindex on Workers version URLs. Worker-generated API/admin responses continue to use their own response security headers.


## Workspace cloud API source audit clarification — 2026-12-29

The current PR branch includes a tenant-scoped workspace snapshot API at `GET/PUT /account/businesses/:businessId/workspace-state`, a corresponding additive migration (`account-workspace-sync-migration.sql`), and focused tests in `tests/workspace-cloud-sync.test.mjs`. The browser UI integration is also present in `public/workspace.html`: it checks the authenticated account, lists linked businesses, reads/saves revisioned snapshots through same-origin requests, and requires loading an existing snapshot before replacing it. Automated tests cover API membership isolation, empty revision-zero reads, owner/admin-only writes, same-origin JSON validation, bounded schema/revision checks, optimistic compare-and-swap writes, stale-revision conflicts, and the browser UI's same-origin/load-before-overwrite contract.

This supersedes the earlier broad statement that the workspace is local-only as a description of the entire current source tree: the browser workspace still has local-first behavior, while a cloud-sync API foundation is present in the PR source. It does **not** establish that cloud sync is enabled, deployed, migrated, or verified against a persistent Preview D1 database. The API is under the default-off `ACCOUNT_AUTH_ENABLED` gate and depends on the account schema and membership records. The browser UI is source-integrated but cannot operate until the same-origin Worker is deployed with the account routes enabled after all release gates. Do not store real customer or financial data in it until the isolated migration, authenticated browser operation, persistence/reload, backup/restore, and cross-tenant tests are verified.

This was a source and test review only. No D1 migration, database write, secret change, deployment, or merge occurred.
