# BOTNEXA — Remsy Claude AI Integration Specification

Status: Proposed architecture and implementation requirements  
Platform: BOTNEXA  
Assistant persona: Remsy (canonical spelling; do not use Emmy/Ramsey as user-facing names)  
Date recorded: 2026-12-25

## 1. Goal

Improve Remsy's understanding, conversational behavior, and response quality by connecting the assistant to Anthropic Claude through the official Messages API.

This document records the requested Claude integration specification. It does not authorize replacing the current production AI provider or deploying changes. Implement in a separate reviewed change and preserve existing BOTNEXA functionality.

## 2. Required behavior and architecture

1. Provide a simple, responsive chat interface that works on mobile and desktop.
2. Keep model requests on the server. The browser must never receive or contain the Anthropic API key.
3. Keep the model identifier in a separate environment/configuration variable so it can be changed without editing application logic.
4. Send the conversation history with each Messages API request. Anthropic Messages API is stateless; include prior user and assistant turns in each request.
5. Stream assistant output incrementally to the browser using server-sent events (SSE) or an equivalent streaming transport.
6. Show a friendly, non-technical message when a request fails. Never expose API keys, stack traces, provider internals, or raw secrets.
7. Apply per-user/per-session rate limits and request-size/history limits to control abuse and cost.
8. Validate incoming messages and roles on the server; do not trust arbitrary client-supplied system prompts.
9. Keep the system prompt on the server.
10. Add timeouts, cancellation handling, safe logging, and clear handling for rate-limit and provider errors.

## 3. Requested assistant system prompt

Use this exact prompt as the starting behavior instruction on the server:

"You are a helpful, friendly and thoughtful AI assistant. Reply in the language the user writes in. Use simple, everyday words. Give the direct answer first, then a short explanation with examples if needed. If a question is unclear, ask one short question. Be honest: if you don't know something, say so, and don't present guesses as facts. Be polite and respectful. For health, legal or money matters, give information and suggest checking with a professional. Don't help with harmful or illegal activities."

Project note: apply BOTNEXA's product identity and safety requirements in addition to this baseline prompt. The public-facing assistant name remains Remsy.

## 4. Model configuration

Keep the model ID in a dedicated variable, for example `ANTHROPIC_MODEL`, and keep the API key in a server-only secret named `ANTHROPIC_API_KEY`.

Official Anthropic documentation checked on 2026-12-25 lists `claude-sonnet-5-6` as a current Sonnet model ID. Treat this as a configurable candidate, not a permanent hard-coded value. Re-check Anthropic's model documentation and pricing immediately before implementation/deployment.

Do not put the API key in HTML, browser JavaScript, public configuration, Git, commits, logs, or client-visible error messages. Use the hosting platform's encrypted secret/environment-variable facility.

## 5. Hosting and compatibility decision

The initial request describes a Node.js + Express backend. BOTNEXA currently uses Cloudflare Workers and D1. Do not introduce a second Express server or replace the existing Worker without first reviewing deployment constraints and the existing API contract.

Preferred implementation path: adapt the existing server-side chat endpoint to call Anthropic securely, use the platform's supported streaming response mechanism, and reuse the existing Cloudflare rate-limiter/D1 facilities where appropriate. If Express is genuinely needed, document the separate hosting/runtime and deployment cost before proceeding.

## 6. Free-use and cost constraint

The Claude web app's free plan is not the same as free API access. Anthropic's current Claude API pricing documentation says there is no free API tier or self-serve trial and that new API accounts do not receive free credits; the documented minimum initial credit purchase is USD $5. Therefore, do not promise that direct Claude Messages API usage will be free.

Before selecting Claude for production, compare current model prices, expected token usage, rate limits, and a hard spending cap. If zero-cost operation is mandatory, evaluate a separate compatible provider or existing free allowance without exposing credentials or weakening security.

## 7. Numbered implementation phases

1. Review the current BOTNEXA chat endpoint, provider abstraction, session model, D1 schema, rate limiter, and deployment configuration.
2. Confirm the Anthropic model ID, pricing, API version, and supported region using official documentation.
3. Add server-only Anthropic configuration and secret handling.
4. Implement the Messages API call on the server with the exact baseline system prompt.
5. Pass validated conversation history on every request and enforce context/history limits.
6. Implement incremental streaming from provider to browser.
7. Add friendly error handling, abort/cancel behavior, timeouts, and safe logs.
8. Reuse or extend per-user/session rate limits and add cost safeguards.
9. Add automated tests for prompt placement, history ordering, streaming, cancellation, rate limiting, and secret non-exposure.
10. Validate mobile and desktop UI, then run CI and review the deployment diff.
11. Keep the change behind a safe configuration/feature flag until reviewed.
12. Deploy only after explicit approval; do not silently switch production traffic.

## 8. Official references

- Claude API usage primer: https://platform.claude.com/docs/en/claude_api_primer
- Messages API / conversation history: https://platform.claude.com/docs/en/build-with-claude/working-with-messages
- Streaming Messages API: https://platform.claude.com/docs/en/build-with-claude/streaming
- API overview and authentication/rate limits: https://platform.claude.com/docs/en/api/overview
- Rate limits: https://platform.claude.com/docs/en/api/rate-limits
- Pricing and API free-tier status: https://platform.claude.com/docs/en/about-claude/pricing

---
This file is a requirements record. It is not a claim that Claude has been integrated, tested, or deployed.
