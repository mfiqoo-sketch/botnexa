# BotNexa AI chat rate-limiting plan

This document prepares an application-level Cloudflare Workers Rate Limiting binding for the public AI chat endpoint. It does not activate a binding or deploy Worker code.

## Why this approach

BotNexa currently uses a `workers.dev` Worker hostname and a GitHub Pages website. Cloudflare's Workers Rate Limiting API runs inside the Worker, so it does not require a custom domain or zone-level WAF rule. The binding is configured through Wrangler's Worker configuration, not the ordinary dashboard rate-limiting rules screen.

Official documentation: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/

## Proposed initial chat limit

- Binding name: `BOTNEXA_CHAT_LIMITER`
- Key: the trusted `CF-Connecting-IP` value, scoped to the public chat route.
- Initial threshold: 20 requests per 60 seconds.
- On denial: return HTTP 429 with a short retry message; do not call OpenRouter.
- Apply the check after basic request validation and before any paid AI-provider request.

IP-based limits are imperfect: people sharing a household, school, office, or mobile-carrier address may share a counter. Review real traffic and adjust the threshold if legitimate customers are affected. Do not use a browser-supplied IP or trust arbitrary forwarding headers.

## Important Cloudflare behavior

- The Workers Rate Limiting API is approximate and eventually consistent.
- Counters are separate in each Cloudflare location; they are not one strict worldwide counter.
- Requests can temporarily exceed the configured threshold while counters synchronize.
- The binding is not currently shown in the Cloudflare dashboard. Monitor HTTP 429 responses through Workers Observability.
- This is an abuse-reduction layer, not a billing cap or guaranteed spending ceiling. Also monitor OpenRouter usage and configure provider-side spending limits where available.

## Configuration requirements

Worker implementation status: the chat route now calls `BOTNEXA_CHAT_LIMITER` after request validation and before the paid AI-provider request. It returns HTTP 429 when the binding denies a request and fails closed with HTTP 503 if the binding is missing, malformed, or throws. The code is covered by allow/deny/missing-binding/error tests. This does not mean the binding is configured or active in Cloudflare.

Before deploying the Worker code:

1. Prepare a Wrangler configuration for the existing Worker entry point `worker.js`.
2. Preserve the existing D1 binding `BOTNEXA_DB` and its exact database ID, plus existing compatibility settings and any other current bindings.
3. Add a `ratelimits` entry named `BOTNEXA_CHAT_LIMITER`, with a positive integer `namespace_id` unique within this Cloudflare account and `simple.limit = 20`, `simple.period = 60`.
4. Confirm the account supports this binding and use Wrangler 4.36.0 or later.
5. Add the matching `env.BOTNEXA_CHAT_LIMITER.limit({ key })` check to the Worker and cover allow, deny, missing-binding, and limiter-error behavior with tests.
6. Configure the binding in the existing Worker project using Wrangler 4.36.0 or later. Do not invent a namespace ID; confirm it is unique in the account. The repository does not yet contain a Wrangler config because the current D1 database ID and all live Worker settings must first be captured accurately.
7. Deploy the complete ES-module Worker, including `account-security.js`, without changing existing secrets or D1 data.
8. Test normal chat, a 429 response, missing-binding fail-closed behavior, and confirm denied requests do not contact OpenRouter.

Do not invent or reuse a namespace ID. Choose one that is confirmed unique in this Cloudflare account. Do not create a partial Wrangler configuration that omits the current D1 binding or other existing settings.

## Existing zone-level rules

The previous zone-level WAF suggestions may still be useful after a custom hostname is connected, but they are not the first choice for the current `workers.dev` setup. Do not claim any edge or Worker rate limit is active until configured, deployed, and tested.

## Public launch boundary

Do not promote unrestricted public AI chat until the Worker rate-limit binding is configured and verified, provider usage is monitored, and the production Worker health endpoint reports the D1 database connected. Self-service account registration and login remain closed until their separate release contract is complete.
