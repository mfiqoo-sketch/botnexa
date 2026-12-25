# BotNexa Cloudflare Worker setup

The public website calls the Cloudflare Worker at:

`https://botnexa-api.mfiqoo.workers.dev`

## AI provider — free-first setup

The Worker is configured to use Cloudflare Workers AI by default:

- Binding name: `AI` (declared in `wrangler.jsonc`).
- Provider variable: `AI_PROVIDER=workers-ai`.
- Default model: `@cf/zai-org/glm-4.7-flash`.
- No external AI API key is required for this Workers AI route.

The provider adapter supports both Cloudflare's native `response` output and OpenAI-style chat completion output, and normalizes streaming responses for the existing BOTNEXA chat API.

Cloudflare's Workers Free plan has a limited daily Workers AI allowance (currently documented as 10,000 Neurons/day). This is not unlimited inference. Requests may fail after the free daily allowance is exhausted. Check the current Cloudflare dashboard and model pricing before relying on a quota. Do not enable paid overage or a paid plan unless explicitly approved.

OpenRouter remains an optional fallback. Only configure the `OPENROUTER_API_KEY` secret if you intentionally change `AI_PROVIDER` to the OpenRouter route. Claude is not connected.

## Required Worker settings

In Cloudflare Dashboard → Workers & Pages → `botnexa-api` → Settings → Variables and Secrets, configure:

- Variable `ADMIN_USERNAME`: a private admin username.
- Secret `ADMIN_PASSWORD`: a strong, unique admin password.
- D1 database binding `BOTNEXA_DB`: the production D1 database, using this exact binding name.

The AI binding is declared in `wrangler.jsonc` and is attached by Wrangler during deployment. Keep API keys and passwords out of GitHub files and chat.

## Create the database tables

Create the Cloudflare D1 database, open its Console, and run the complete SQL in `schema.sql`. Run `business-profile-migration.sql` once to add the `business_profiles` table.

The Worker expects the `businesses`, `conversations`, and `messages` tables. After deploying the latest Worker, open `/admin`, sign in, and save the business name, description, services, pricing, FAQs, contact details, and instructions. The dashboard creates or updates the business record and provides a customer chat link. Remsy uses the saved profile as business-specific reference data.

## Preview and production separation

The Wrangler configuration keeps preview D1 and rate-limit namespaces separate from production. Test the AI binding and chat behavior against the preview environment first. Do not point preview to the production D1 database.

Verify both:
- A non-streaming chat request returns a non-empty reply.
- A streaming chat request returns deltas followed by the existing completion event.

For business chat, verify that the successful user/assistant turn is persisted only in the selected business's D1 conversation.

## Deploy

The repository includes a guarded GitHub Actions deployment workflow for the Worker. It requires these repository Actions secrets:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token authorized to deploy the `botnexa-api` Worker.
- `CLOUDFLARE_ACCOUNT_ID`: the 32-character Cloudflare account ID that owns the Worker.

Never put either value in a source file or send them in chat. The workflow deploys using `wrangler.jsonc` when it runs on an eligible main-branch change or is manually dispatched. If the secrets are absent, deployment is deliberately skipped.

A repository update or successful GitHub test run does not itself deploy the Worker or prove that the live AI binding and quota work. Production deployment must follow preview validation and explicit release approval.

## Verify

- `GET https://botnexa-api.mfiqoo.workers.dev/api/health` should report the D1 connection as connected.
- `POST https://botnexa-api.mfiqoo.workers.dev/api/chat` should return an AI reply when the Workers AI binding is active and the daily allowance is available.
- `/admin` should show the login page; use the credentials configured in Worker settings.
