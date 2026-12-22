# BotNexa deployment batch checklist

Use this checklist when the next Cloudflare deployment is done. GitHub changes do not automatically update the Worker.

## 1. Check D1 tables first

Open Cloudflare Dashboard → Workers & Pages → D1 → `botnexa-db` → Console.

Confirm these tables exist:

- `businesses`
- `conversations`
- `messages`
- `business_profiles`

Do not run SQL again if the corresponding tables already exist.

If the three base tables are missing, run the complete `schema.sql` first.

If `business_profiles` is missing, run `business-profile-migration.sql` after the base tables exist.

If `business_profiles` exists and the base tables are ready, the optional tenant-integrity guard can be applied from `tenant-integrity-migration.sql`. Before running it, execute the preflight query at the top of that file and confirm it returns no rows. If it returns any rows, stop and investigate the mismatched records before applying the triggers. This migration adds database checks; it does not create user accounts or enable multi-business dashboards.

## 2. Account authentication release contract

Review `ACCOUNT_AUTH_RELEASE_CONTRACT.md` before implementing or deploying account endpoints. It records the required email-provider choice, endpoint behavior, rate limits, tenant checks, and release tests. It does not authorize a production migration or deployment.

## 3. Account foundation migration (not ready for production)

`account-foundation-migration.sql` is a prepared schema draft for users, business memberships, hashed sessions, and one-time verification/recovery tokens. It is **not** part of the current deployment batch. Do not run it on D1 until the account authentication Worker, email verification/recovery delivery, membership-scoped dashboard APIs, rate limiting, and rollback plan are complete and reviewed. It creates no user and does not assign an owner to the existing business.

## 4. Prepare Worker rate limiting before public AI launch

Review `RATE_LIMITING_SETUP.md`. The preferred first layer is a Cloudflare Workers Rate Limiting binding, which works inside the Worker and does not require a custom hostname. It must be configured through Wrangler and is approximate, not a strict worldwide quota.

Before deployment:

- Confirm a positive integer namespace ID unique to this Cloudflare account.
- Preserve the existing D1 binding name `DB` and database `botnexa-db` (or use `BOTNEXA_DB` if the binding is deliberately renamed later). Worker source supports either name. Preserve the exact database ID and all existing Worker settings and bindings.
- Add the `BOTNEXA_CHAT_LIMITER` binding with the reviewed threshold.
- The Worker source now enforces the `BOTNEXA_CHAT_LIMITER` binding before calling OpenRouter and fails closed if the binding is missing or errors.
- Configure the binding through Wrangler (4.36.0 or later) with a unique account namespace ID. The repository does not yet include a Wrangler config because the exact live D1 database ID and other Worker settings must be preserved first.
- Test allowed requests, HTTP 429 denials, and fail-closed behavior; rejected requests must not call OpenRouter.
- Confirm monitoring and provider usage controls.

Do not deploy a partial Wrangler configuration, guess the D1 database ID, or claim rate limiting is active before a successful test. If the binding is not configured, unrestricted public AI chat is not ready for promotion.

## 5. Deploy the latest Worker

Open Workers & Pages → `botnexa-api`.

Deploy the Worker as an ES module using the latest files from the repository's `main` branch.

**Important:** the current `worker.js` imports security helpers from `./account-security.js`. The deployment must include **both** files in the same Worker module bundle/project, preserving that relative import. Do not paste or deploy `worker.js` by itself. Use a deployment method that supports ES-module file imports (for example, Wrangler with both files in the project, or the Cloudflare editor with `account-security.js` added as a separate module file). Save and deploy only after the bundle contains both files.

Keep these existing settings intact:

- D1 binding name currently in Cloudflare: `DB` (Worker also accepts `BOTNEXA_DB`)
- D1 database: `botnexa-db`
- Secret: `OPENROUTER_API_KEY`
- Variable: `ADMIN_USERNAME`
- Secret: `ADMIN_PASSWORD`
- Future account release only: dedicated secret `ACCOUNT_RATE_LIMIT_SECRET` (at least 32 characters; do not reuse the OpenRouter key).

Never put secret values in GitHub or in this file.

## 6. Verify the Worker

Open:

- `https://botnexa-api.mfiqoo.workers.dev/` — should report BotNexa online.
- `https://botnexa-api.mfiqoo.workers.dev/api/health` — should report database connected.
- `https://botnexa-api.mfiqoo.workers.dev/admin` — should show the admin login page.

Sign in with the credentials already configured in Cloudflare. Confirm the business profile loads and can be saved.

### Admin conversation inbox checks

After deploying the latest Worker:

- Sign in at `/admin` with the existing admin account.
- Select a business that has customer conversations and refresh the inbox.
- Confirm recent conversation previews and message counts appear.
- Open a conversation and confirm customer and REMSY messages are readable.
- Switch to another business and confirm only that business's conversations appear.
- Confirm unauthenticated inbox API requests are rejected.
- This feature uses the existing `conversations` and `messages` tables; no new D1 migration or binding is required.

## 7. Verify the customer experience

Open the published website:

`https://mfiqoo-sketch.github.io/botnexa/`

Test:

1. Open REMSY, send a short message and confirm an AI reply.
2. Start a new chat and confirm the browser conversation clears.
3. Open the saved business chat link from the admin page and confirm REMSY uses the saved business details.
4. Confirm the data-handling notice is visible below the message box.
5. Confirm a long conversation continues by sending only the newest context that fits the API limits.
6. Confirm the chat rate limiter returns HTTP 429 at the configured threshold and denied requests do not reach OpenRouter.

## 8. Important deployment boundary

- GitHub Pages may publish the website changes automatically from `main`.
- Worker code and Worker bindings require a separate Cloudflare Worker deployment.
- D1 migrations are separate from Worker deployment and should only be run when their tables are missing.
- This checklist does not perform any deployment or database changes by itself.

## Account API release boundary

Account-session and membership-scoped API routes are now present in Worker source, but they are not production-ready until the account foundation migration is approved and applied. Do not run `account-foundation-migration.sql` yet.

Before enabling account registration or login:
- Select and configure an email provider for verification and password recovery.
- Activate and verify edge/application rate limiting for login, registration, verification resend and recovery.
- Review the account migration, backup and rollback plan.
- Confirm the current business ownership mapping; do not guess or seed an owner.
- Deploy the latest Worker module files together, preserving `account-security.js` imports.
- Test account session, business membership, profile read/write, logout and cross-tenant denial.
- Obtain explicit approval before the production D1 migration and Worker deployment.
