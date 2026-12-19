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

The Worker expects the `businesses`, `conversations`, and `messages` tables. Add a business row with a unique text `id`, a `name`, and `status='active'` before using the optional `businessId` conversation-saving feature.

## Deploy

After setting the bindings and secrets, deploy the existing `worker.js` as the Worker named `botnexa-api`.

## Verify

- `GET https://botnexa-api.mfiqoo.workers.dev/` should return BotNexa online status.
- `GET https://botnexa-api.mfiqoo.workers.dev/api/health` should report the D1 connection as connected.
- `POST https://botnexa-api.mfiqoo.workers.dev/api/chat` should return an AI reply after the OpenRouter secret is configured.
- `/admin` should show the login page; use the credentials configured in Worker settings.

The repository update does not itself deploy the Worker or configure Cloudflare secrets/database bindings. Those steps must be completed in Cloudflare.
