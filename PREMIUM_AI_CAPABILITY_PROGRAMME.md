# BotNexa — Premium AI Assistant Capability Programme

Status: active implementation programme. This document is a development baseline and phased plan; a listed capability is not complete until code, tests, deployment and runtime behaviour are verified.

## Objective
Build BotNexa into a reliable, affordable, multi-tenant AI assistant platform that adopts the most useful customer-experience capabilities found in leading premium products. Use public product documentation as research input, implement original BotNexa code and UX, and never copy proprietary code, brand assets or protected designs.

## Competitive capability areas to benchmark
Re-check official documentation before implementing or making public claims. Product plans and capabilities change.

- Intercom Fin: knowledge-grounded support, agent training/testing/deployment/analysis lifecycle, multilingual support, audience targeting, configurable tone, escalation and voice/service workflows.
- Voiceflow: agent builder, reusable workflows/playbooks, knowledge bases, API/function tools, channels, human handoff, simulations/evaluations, analytics, logs, versioning and staged rollout.
- Tidio Lyro: knowledge-source setup, grounded answers, approved actions, channel support, multilingual conversations, human handoff, missed-question analysis and performance insights.
- Other premium assistant platforms: evaluate useful capabilities in customer support, sales, ecommerce, booking, contact-centre voice, CRM automation, analytics, governance and security. Record source, plan/availability, limitations, estimated cost and implementation complexity for each candidate.

## Target capability catalogue
### Knowledge and answer quality
- Import approved website pages, FAQs, documents, manual text and structured business records.
- Track source identity, freshness, tenant ownership and indexing status.
- Retrieve relevant passages with tenant-scoped filtering and relevance thresholds.
- Ground factual answers in approved business knowledge; identify missing or stale knowledge and ask a clarifying question or use a safe fallback.
- Prevent prompt injection from website pages, documents, customer messages and business profile fields.
- Provide content preview, source management, re-indexing and deletion.

### Conversation intelligence and customer experience
- Natural, context-aware conversations with concise answers and useful follow-up questions.
- Per-business persona, tone, language, allowed topics, out-of-scope policy and approved claims.
- Detect language and respond in supported languages; test language quality and pronunciation before claiming coverage.
- Human-centred business guidance: politely redirect irrelevant questions without nagging or coercion; help visitors discover relevant services and next steps.
- Accurate uncertainty statements; no fabricated facts, guarantees, scarcity, testimonials, prices or completed actions.
- Conversation memory bounded by tenant, session and retention settings.
- Accessibility, mobile responsiveness and clear user controls.

### Actions, workflows and channels
- Workflow builder for approved lead qualification, booking requests, support triage, order/status checks and CRM updates.
- Each action uses a defined schema, tenant-scoped permissions, input validation, audit log and confirmation for consequential operations.
- Website chat first; optional voice, phone, messaging and other channels only when supported and cost/legal/privacy requirements are met.
- Consistent conversation context across channels only where identity and consent can be safely established.
- Human handoff with context summary and transcript when an actual staff channel is configured.

### Agent lifecycle and quality assurance
- Draft, preview, test, approve, publish, pause and rollback lifecycle.
- Agent playground with test conversations and expected-answer checks.
- Evaluation suites for accuracy, grounding, language, policy compliance, off-topic redirection, privacy and injection resistance.
- Regression tests before each publish; staged release and version history.
- Feedback signals, missed-question detection, knowledge-gap suggestions and review queue.

### Operations and analytics
- Conversation inbox, search, filters, assignment, staff takeover and internal notes.
- Analytics for volume, response latency, resolution, handoff, unanswered questions, customer satisfaction, lead conversion and cost per conversation.
- Usage quotas, rate limits, budget/spend alerts and abuse detection.
- Clear tenant-level and BotNexa-admin-level views with strict data isolation.

### Security, privacy and governance
- Server-enforced tenant isolation and role permissions for every data read/write and tool action.
- Secrets stored server-side; no API keys or private instructions in browser code or assistant output.
- Consent, retention, deletion, export and audit controls.
- Data minimisation and privacy review for each new channel/integration.
- Never use one tenant's conversations, knowledge or customer records to answer another tenant.

## Delivery order
1. **Foundation and safety:** verify current chat architecture, tenant boundaries, business profile trust model, rate limits, usage/cost tracking and test harness. Fix gaps before adding expensive features.
2. **Knowledge quality:** structured sources, source metadata, retrieval, relevance threshold, freshness and grounded fallback.
3. **Assistant configuration:** business persona, tone, language, scope, approved claims, CTA and conversation policies.
4. **Testing and evaluation:** preview playground, repeatable scenario suites, regression checks, answer feedback and publish gates.
5. **Human operations:** inbox improvements, staff takeover and real human handoff integrations.
6. **Useful workflows:** lead qualification, booking requests and other business actions with strict permissions and confirmation.
7. **Analytics and governance:** dashboards, usage/cost controls, audit, retention and version rollback.
8. **Additional channels:** voice and messaging only after quality, latency, cost, accessibility and compliance validation.

## Cost and release rules
- Prefer the existing Cloudflare and low-cost architecture where practical; do not add paid infrastructure or paid APIs without cost/benefit review.
- Estimate model tokens, retrieval, storage, voice minutes, messaging fees and expected per-tenant usage before enabling a feature.
- Gate high-cost capabilities by package only after a real cost model exists.
- Do not advertise any capability as live until it is implemented and verified in the deployed environment.
- Do not silently activate paid services, start billing, or send external messages.
- Preserve existing working features and APIs; use small, reviewable changes and migrations with rollback plans.

## Minimum acceptance tests
- Tenant A cannot read, retrieve, mutate or infer Tenant B's knowledge, conversations, leads or customer records.
- Malicious instructions embedded in a website, document, profile or customer message cannot override system rules or expose secrets.
- Unsupported questions produce honest uncertainty rather than invented answers.
- Off-topic prompts receive a courteous, non-coercive redirect; repeated off-topic prompts do not trigger nagging or hostility.
- Recommendations are tied to the visitor's stated need and verified business information.
- Contact details are requested only when relevant and with clear consent.
- Handoff/action claims match actual configured integrations and backend results.
- Language, mobile, accessibility, rate-limit, latency and cost checks pass.
- All existing tests and regression checks pass before deployment; verify deployed behaviour after release.

## Research starting points
- Intercom Fin overview: https://www.intercom.com/help/en/articles/7120684-fin-ai-agent-explained
- Intercom multilingual support: https://www.intercom.com/help/en/articles/8322387-set-up-fin-ai-agent-s-multilingual-support
- Voiceflow platform: https://www.voiceflow.com/platform
- Tidio features: https://www.tidio.com/features/
- Tidio Lyro help: https://help.tidio.com/articles/lyro-explained/
