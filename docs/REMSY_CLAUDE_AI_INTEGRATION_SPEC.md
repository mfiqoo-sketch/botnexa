# BOTNEXA — Remsy Claude AI Integration Specification

**Status:** Requirements and architecture review; implementation not yet enabled  
**Platform:** BOTNEXA  
**Assistant identity:** Remsy  
**Reviewed:** 2026-12-25

## 1. Goal

Improve Remsy's understanding, conversational behavior, and response quality by evaluating Anthropic Claude through the official Messages API.

This document records the requested requirements and the existing-system review. It does not claim Claude has been integrated, tested against a live API key, or deployed.

## 2. Requested chat requirements

1. A responsive chat interface for mobile and desktop.
2. A separate server-side API call. The browser must never receive the Anthropic API key.
3. A configurable model identifier, kept separate from application logic.
4. Conversation history included in each Messages API request. The Messages API is stateless; previous user and assistant turns must be sent again.
5. Streaming output so the response appears incrementally.
6. Friendly user-facing errors; never expose raw provider errors, stack traces, or secrets.
7. Per-user/session rate limiting, request-size limits, history limits, and cost controls.
8. Server-side validation of roles, message sizes, and conversation order.
9. The system prompt remains server-controlled and cannot be overridden by browser input.
10. Timeouts, cancellation, safe logging, and tests for provider failures.

## 3. Requested baseline system prompt

Use this exact text as the baseline behavior instruction on the server:

> You are a helpful, friendly and thoughtful AI assistant. Reply in the language the user writes in. Use simple, everyday words. Give the direct answer first, then a short explanation with examples if needed. If a question is unclear, ask one short question. Be honest: if you don't know something, say so, and don't present guesses as facts. Be polite and respectful. For health, legal or money matters, give information and suggest checking with a professional. Don't help with harmful or illegal activities.

This baseline must be combined with—not substituted for—BOTNEXA's existing richer Remsy system rules. Preserve Pakistani Urdu-script replies by default (Roman Urdu when requested or when the customer writes in Roman Urdu), selected-business grounding, privacy, electrical/technical troubleshooting safety, and the prohibition on invented prices, services, availability, or actions.

## 4. Current Claude model and pricing check

Official Anthropic documentation checked on 2026-12-25:

- **Claude Sonnet 5.6 API model ID:** `claude-sonnet-5-6`.
- **Sonnet 5.6 standard price:** USD $2 per million input tokens and USD $10 per million output tokens.
- **Claude Haiku 5.5 API model ID:** `claude-haiku-5-5`; listed from USD $0.10 per million input tokens and USD $0.50 per million output tokens. This is a lower-cost candidate, but must be evaluated for Remsy answer quality before selection.
- Keep the model identifier in a dedicated setting such as `ANTHROPIC_MODEL`. Do not hard-code it throughout the Worker.

References:
- Model: https://platform.claude.com/docs/en/models/sonnet-5-6/overview
- Current models: https://platform.claude.com/docs/en/models/overview
- Model IDs/versioning: https://platform.claude.com/docs/en/about-claude/models/model-ids-and-versions
- Pricing: https://platform.claude.com/docs/en/about-claude/pricing

Re-check model availability, pricing, API version, and account limits immediately before any live integration or deployment.

## 5. API access and zero-cost constraint

Anthropic's current API pricing documentation says the Claude API has no free tier or self-serve trial and new accounts do not include free credits. The documented minimum initial credit purchase is USD $5. A Claude consumer-app free plan is not the same as free API access.

Therefore, direct Claude Messages API usage cannot be promised as permanently free. If a zero-cost requirement is mandatory, keep the current provider available and evaluate other eligible provider options separately. Never weaken credential security to avoid provider costs.

## 6. Existing BOTNEXA architecture reviewed

The current PR branch uses a **Cloudflare Worker**, not a Node.js/Express server. The existing chat endpoint is `POST /api/chat` in `worker.js`.

Existing capabilities that must be preserved:

- Server-side provider request through the current OpenRouter integration.
- A configurable-in-code model constant (`MODEL`) for the current provider.
- Validation of alternating user/assistant message history, message count, character limits, and request size.
- Cloudflare `BOTNEXA_CHAT_LIMITER` applied before paid provider calls.
- Trusted business profile context loaded from D1; browser-supplied business profile content is not trusted.
- D1 conversation persistence for business chats.
- Server-Sent Events (SSE) streaming.
- Existing frontend SSE packet contract: `{ type: "delta", text }`, followed by `{ type: "done", conversationId }` or a friendly `{ type: "error", error }`.
- Existing frontend cancellation/stop handling.

The browser currently reads the SSE stream and renders `delta` packets. Keep this packet contract unchanged so the existing chat UI does not need an unnecessary rewrite.

## 7. Hosting and compatibility decision

Do not add a second Express server just to copy the generic example. That would create a separate deployment, hosting configuration, and additional operational complexity.

Preferred path: add a provider adapter to the existing Worker. Keep OpenRouter operational behind an explicit provider setting until Claude has passed tests. A provider switch must not silently route production traffic to a paid API.

Use server-only settings:
- `ANTHROPIC_API_KEY`: encrypted Worker secret; never a plain text variable or committed file.
- `ANTHROPIC_MODEL`: model identifier in Worker configuration.
- A server-side provider selection setting, defaulting to the existing provider until explicit review and approval.

Do not store API keys in HTML, browser JavaScript, public configuration, Git history, logs, D1 business profiles, or client-visible error responses.

## 8. Numbered implementation phases

1. Finish reviewing the existing `POST /api/chat` request/response contract and provider boundary.
2. Confirm the current Anthropic model ID, price, API version, and supported account settings from official documentation.
3. Add a server-only Anthropic configuration and encrypted-secret handling.
4. Build the Messages API request using top-level `system`, validated `messages`, configurable `ANTHROPIC_MODEL`, and the required Anthropic authentication/version headers.
5. Convert the current validated history into Anthropic's user/assistant message format. Keep the system prompt separate from the messages array.
6. Preserve the existing business context, language rules, global admin guidance, and Remsy safety rules.
7. Parse Anthropic SSE events. Forward only text deltas from `content_block_delta` events where `delta.type === "text_delta"` into BOTNEXA's existing `delta` packet.
8. Handle `message_stop`, provider error events, incomplete streams, timeouts, and browser cancellation. Do not expose provider diagnostics to customers.
9. Reuse the existing rate limiter and request/history limits. Add provider usage accounting and a configurable spending ceiling where the hosting/billing facilities permit.
10. Add automated tests for request mapping, history ordering, system prompt placement, SSE parsing, provider errors, cancellation, rate limits, and secret non-exposure.
11. Keep the existing provider available and Claude behind an explicit feature/provider setting until functional and cost tests pass.
12. Validate desktop/mobile behavior, run CI, review the exact deployment diff, and request explicit approval before any production switch.

## 9. Acceptance checks

- Existing `POST /api/chat` route and browser request shape remain compatible.
- Existing OpenRouter provider remains usable during evaluation.
- Anthropic API calls originate only from the Worker.
- API key is stored only as an encrypted server secret.
- Conversation history is sent in valid alternating user/assistant order.
- System prompt is server-owned and cannot be supplied or replaced by the browser.
- Anthropic SSE text deltas map to the existing BOTNEXA SSE contract.
- Existing D1 history, trusted business context, rate limiting, and frontend stop behavior continue working.
- Errors shown to customers are friendly and do not contain credentials or internal stack traces.
- Tests verify no API key is present in source files, browser output, logs, or API responses.
- Production provider selection is not changed without explicit approval.

## 10. Official API references

- API usage primer: https://platform.claude.com/docs/en/claude_api_primer
- Messages API: https://platform.claude.com/docs/en/build-with-claude/working-with-messages
- Streaming: https://platform.claude.com/docs/en/build-with-claude/streaming
- API overview and authentication: https://platform.claude.com/docs/en/api/overview
- Rate limits: https://platform.claude.com/docs/en/api/rate-limits
- Pricing and free-tier status: https://platform.claude.com/docs/en/about-claude/pricing

---

**Implementation state:** Requirements documented and current Worker architecture reviewed. No Anthropic API key has been configured, no live Claude request has been made, and no production provider switch or deployment has occurred.

## Zero-budget Cloud AI implementation update (2026-12-25)

The first implementation candidate is Cloudflare Workers AI, using the native Worker binding rather than a separate paid API key.

- Provider adapter: `workers-ai-provider.js`.
- Default candidate model: `@cf/zai-org/glm-4.7-flash`.
- Worker binding: `AI`, configured in `wrangler.jsonc`.
- Provider selection: `AI_PROVIDER=workers-ai` in the deployment configuration.
- The adapter sends the validated system prompt and complete selected conversation history to Workers AI.
- Streaming uses the Workers AI text-generation SSE response and is passed through the existing Worker stream contract adapter.
- OpenRouter remains available as a separately selectable provider; it is not the default in the updated deployment configuration.
- No Claude API key or other paid-provider secret is required for this route.

Cost and quota guardrails:
- Cloudflare documents a Free-plan allowance of 10,000 Neurons per day. On the Free plan, requests stop when the daily allocation is exceeded; they do not automatically become paid usage.
- The model is currently listed among models available on Workers Free. Re-check model eligibility and quota before each production change.
- This is a limited free allowance, not unlimited free inference. Production usage must be monitored and tested against the daily quota.

Validation still required before merge/deployment:
- Run the repository's complete GitHub Actions suite on the latest PR head.
- Test the live Workers AI binding in a non-production preview.
- Confirm real streaming packet compatibility, response quality in English and Pakistani Roman Urdu, and D1 persistence.
- Verify the account's Workers AI quota and model access from the Cloudflare dashboard.
- Do not merge or deploy without the user's explicit authorization.
