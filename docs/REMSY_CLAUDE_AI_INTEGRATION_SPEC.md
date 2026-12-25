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

Official Anthropic documentation checked on 2026-12-25 lists `claude-sonnet-5-6` as the current Sonnet API model ID. The published standard price is $2 per million input tokens and $10 per million output tokens. Claude Haiku 5.5 is listed from $0.10 per million input tokens and $0.50 per million output tokens, making it a lower-cost candidate but one that must be benchmarked for Remsy's quality requirements. Recommended first evaluation candidate: `claude-sonnet-5-6`; keep the value configurable as `ANTHROPIC_MODEL`. Re-check model availability, price, and account limits immediately before implementation/deployment.

Do not put the API key in HTML, browser JavaScript, public configuration, Git, commits, logs, or client-visible error messages. Use the hosting platform's encrypted secret/environment-variable facility.

## 5. Existing BOTNEXA architecture findings (reviewed 2026-12-25)\n\nThe current PR branch already has a Cloudflare Worker backend in `worker.js`; it is not a Node.js/Express application. The existing chat endpoint is `POST /api/chat`. It already validates alternating user/assistant history, caps requests and history, applies `BOTNEXA_CHAT_LIMITER`, loads trusted business profile context from D1, supports SSE streaming, and persists business conversations. The browser currently consumes SSE packets with `type: \"delta\"`, `type: \"done\"`, and `type: \"error\"`.\n\nThe current provider is OpenRouter (`OPENROUTER_API_KEY`) using a Chat Completions-compatible request. The current model identifier is held in a top-level `MODEL` constant. Therefore, a provider migration must preserve the existing Worker route, request validation, business context, database persistence, rate limiting, frontend SSE packet contract, cancellation behavior, and friendly errors. Do not introduce a second Express server just to follow the generic example.\n\nThe requested short system prompt must be incorporated as a baseline behavior layer, not blindly replace the existing richer Remsy system prompt. Existing language rules (especially Pakistani Roman Urdu), business-profile grounding, safety rules, and no-fabrication requirements must remain intact.\n\n## 6. Hosting and compatibility decision

The initial request describes a Node.js + Express backend. BOTNEXA currently uses Cloudflare Workers and D1. Do not introduce a second Express server or replace the existing Worker without first reviewing deployment constraints and the existing API contract.

Preferred implementation path: adapt the existing server-side chat endpoint to call Anthropic securely, use the platform's supported streaming response mechanism, and reuse the existing Cloudflare rate-limiter/D1 facilities where appropriate. If Express is genuinely needed, document the separate hosting/runtime and deployment cost before proceeding.

## 7. Free-use and cost constraint

The Claude web app's free plan is not the same as free API access. Anthropic's current Claude API pricing documentation says there is no free API tier or self-serve trial and that new API accounts do not receive free credits; the documented minimum initial credit purchase is USD $5. Therefore, do not promise that direct Claude Messages API usage will be free.

Before selecting Claude for production, compare current model prices, expected token usage, rate limits, and a hard spending cap. If zero-cost operation is mandatory, evaluate a separate compatible provider or existing free allowance without exposing credentials or weakening security.

## 8. Numbered implementation phases

1. Review the current BOTNEXA `POST /api/chat` endpoint, provider abstraction, session model, D1 schema, rate limiter, SSE frontend contract, and deployment configuration.
2. Confirm the Anthropic model ID, pricing, API version, and supported region using official documentation.
3. Add server-only Anthropic configuration and secret handling.
4. Implement the Messages API call on the existing Worker using top-level `system`, validated `messages`, configurable `ANTHROPIC_MODEL`, server-only `ANTHROPIC_API_KEY`, and the Anthropic API version header. Preserve the richer existing Remsy system rules while adding the requested baseline behavior.
5. Pass validated conversation history on every request and enforce context/history limits.
6. Parse Anthropic SSE events and forward only text deltas through the existing BOTNEXA packet contract (`type: \"delta\"`, then `done` or friendly `error`) so the current frontend remains compatible.
7. Add friendly error handling, abort/cancel behavior, timeouts, and safe logs.
8. Reuse or extend per-user/session rate limits and add cost safeguards.
9. Add automated tests for prompt placement, history ordering, streaming, cancellation, rate limiting, and secret non-exposure.
10. Validate mobile and desktop UI, then run CI and review the deployment diff.
11. Keep the change behind a safe configuration/feature flag until reviewed.
12. Deploy only after explicit approval; do not silently switch production traffic.

## 9. Official references

- Claude API usage primer and current model IDs/prices: https://platform.claude.com/docs/en/claude_api_primer\n- Current model selection and pricing: https://platform.claude.com/docs/en/about-claude/models/choosing-a-model
- Messages API / conversation history: https://platform.claude.com/docs/en/build-with-claude/working-with-messages
- Streaming Messages API and SSE event types (`content_block_delta` / `text_delta`): https://platform.claude.com/docs/en/build-with-claude/streaming
- API overview and authentication/rate limits: https://platform.claude.com/docs/en/api/overview
- Rate limits: https://platform.claude.com/docs/en/api/rate-limits
- Pricing and API free-tier status: https://platform.claude.com/docs/en/about-claude/pricing

---
This file is a requirements record. It is not a claim that Claude has been integrated, tested, or deployed.
\n\n## 10. Integration acceptance checks\n\n- The current `POST /api/chat` URL and browser payload shape remain compatible.\n- Existing OpenRouter operation remains available behind an explicit provider setting until Claude has passed tests; do not silently switch production traffic.\n- The Worker uses the Anthropic Messages API endpoint and server-side secret only.\n- Anthropic SSE `content_block_delta` events are decoded; only `delta.type === \"text_delta\"` is forwarded to the UI. Handle `message_stop`, provider error events, unknown events, stream cancellation, and incomplete streams safely.\n- Existing D1 conversation history, business context, rate limiting, request limits, and frontend stop/regenerate/new-chat behavior continue to work.\n- No API key appears in repository files, browser bundles, API responses, logs, or tests.\n- Add tests for history conversion, system prompt placement, provider errors, SSE parsing, cancellation, rate limits, and compatibility with the current UI packet format.\n