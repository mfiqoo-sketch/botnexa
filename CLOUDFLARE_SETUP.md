# BotNexa Worker setup

The public website calls the Cloudflare Worker at:

`https://botnexa-api.mfiqoo.workers.dev`

## Required Worker settings

In Cloudflare Dashboard → Workers & Pages → `botnexa-api` → Settings → Variables and Secrets, configure:

- Secret `OPENROUTER_API_KEY`: your OpenRouter API key.
- Variable `ADMIN_USERNAME`: a private admin username.
- Secret `ADMIN_PASSWORD`: a strong, unique admin password.
- D1 database binding named `BOTNEXA_DB`: bind the Cloudflare D1 database to the Worker using this exact variable name.

Do not put API keys or passwords in GitHub files or send them in chat.

## Create the database tables

Create a Cloudflare D1 database, open its Console, and run the complete SQL in `schema.sql`.

The Worker expects the `businesses`, `conversations`, and `messages` tables. Run `business-profile-migration.sql` once to add the `business_profiles` table. After deploying the latest Worker, open `/admin`, sign in, and save your business name, description, services, pricing, FAQs, contact details, and instructions. The dashboard creates or updates the business record and provides a customer chat link. Share that link so customer messages include the correct `businessId` and Sophie can use the saved profile.

## Deploy

The repository now includes a guarded GitHub Actions deployment workflow for the Worker. To enable automatic deployment, add these two repository Actions secrets in GitHub → Settings → Secrets and variables → Actions:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token authorized to deploy the `botnexa-api` Worker.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID that owns the Worker.

Never put either value in a source file or send it in chat. Once both secrets exist, changes to `worker.js`, `account-security.js`, or `wrangler.jsonc` will deploy the Worker using the repository's Wrangler configuration. That configuration includes the production D1 and chat rate-limit bindings. If the secrets are absent, the workflow deliberately skips deployment and reports that setup is still required.

The repository update by itself does not deploy the Worker or configure Cloudflare secrets/database bindings.

## Verify

- `GET https://botnexa-api.mfiqoo.workers.dev/` should return BotNexa online status.
- `GET https://botnexa-api.mfiqoo.workers.dev/api/health` should report the D1 connection as connected.
- `POST https://botnexa-api.mfiqoo.workers.dev/api/chat` should return an AI reply after the OpenRouter secret is configured.
- `/admin` should show the login page; use the credentials configured in Worker settings.

The repository update does not itself deploy the Worker or configure Cloudflare secrets/database bindings. Those steps must be completed in Cloudflare.
