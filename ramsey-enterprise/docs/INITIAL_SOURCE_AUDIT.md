# RAMSEY AI — Initial Source Audit

Audit basis: the 32 source files and the external-service/limitations notes supplied in the project conversation. This is a preliminary source audit, not a claim that the entire original project was received or executed.

## Critical — must be resolved before any production exposure

1. **Tenant identity is client-controlled in chat.** The supplied chat route and UI accept a tenant ID from the request body, while the embed widget exposes a raw tenant identifier. Tenant identity must be derived from a verified session or a signed, origin-bound embed token.
2. **Embed origin enforcement is incomplete.** The supplied widget sends a tenant ID but the chat API does not enforce a strict tenant domain allowlist. Validate normalized Origin/Referer against the tenant allowlist and reject missing/invalid external origins according to a documented policy.
3. **Authentication entry point is missing.** Session signing/verification helpers exist in the supplied code, but the login route, password verification, secure HttpOnly cookie, and initial tenant/admin seed path are outstanding.
4. **In-memory rate limiting is not serverless-safe.** A process-local Map can be bypassed across instances and restarts. Use shared storage (for example, Upstash Redis) or a platform-supported shared limiter.
5. **RAG grounding is not sufficiently strict.** Similarity matches alone do not prove that an answer is supported. Add evidence-aware answer validation, explicit abstention, citation-to-claim checks, prompt-injection isolation, provider timeouts, and a safe human-handover fallback.
6. **Tenant relational integrity needs strengthening.** Chat message/session relations must enforce that both records belong to the same tenant, not merely carry independent tenant IDs.

## High — required for a reliable first release

- Replace or redesign the Float[] embedding field before scaling vector search. Evaluate pgvector with indexed, tenant-filtered retrieval and migration compatibility.
- Make publish/version/audit writes transactional and protect version increments from concurrent publish races.
- Make knowledge creation and audit logging transactional; do not mark an item indexed when embedding generation fails.
- Validate and canonicalize allowed domains; reject malformed values, duplicates, ports/paths where not supported, and unsafe URL fetching. Protect any URL ingestion from SSRF.
- Scope every query by the authenticated tenant and enforce role permissions at the API boundary.
- Harden custom token verification against malformed claims and signature-length mismatches; validate cookie flags and token expiry.
- Avoid trusting X-Forwarded-For unless it is supplied by a trusted proxy.
- Add pagination, content limits, duplicate handling, and explicit deletion/update behavior to knowledge management.
- Add robust API response parsing, request cancellation/timeout, loading states, and duplicate-submit prevention to client components.
- Do not use hardcoded demo tenant IDs, sample pricing/KPI values, or example embed hosts in production UI.
- Complete the missing login endpoint and tenant seed script before any authenticated workflow can be tested end-to-end.

## Incomplete modules and user experience

- ModulePanel is a placeholder for Support, Security, Analytics, and Admin; it is not a working implementation.
- The Studio configurator renders mostly the same controls for unrelated sections; settings need section-specific presentation and persisted loading.
- Chat currently lacks Stop, Regenerate, Copy, timestamps, robust retry/error states, and complete session lifecycle behavior.
- Embed manager needs real tenant-specific snippet loading, domain validation, clipboard failure feedback, and loading states.
- Workspace navigation and module pages need server-side role guards in addition to feature-flag checks.
- The dashboard contains hardcoded KPI values; replace with tenant-scoped analytics queries.
- The roadmap must remain disabled in both UI and APIs until each capability is independently implemented and tested.

## Schema and migration checks

- Reconcile Prisma schema defaults with the initial SQL migration.
- Enforce same-tenant composite foreign keys for session/message relationships.
- Review indexes for tenant-scoped queries and uniqueness constraints for tenant/user identities.
- Replace untyped publication actor IDs with a relation or validated actor reference.
- Add explicit structured business knowledge where appropriate (profile, products/prices, policies, FAQs), while preserving source provenance and update history.
- Verify migrations against a disposable PostgreSQL database before applying them to any shared or production database.

## Foundation status

A new isolated Next.js application foundation has been started under ramsey-enterprise/ on branch ramsey-ai-foundation. The legacy root application and main branch have not been modified. Foundation files include the package manifest, strict TypeScript configuration, Next.js/Tailwind/PostCSS setup, environment template, app shell, module registry, disabled roadmap flags, and CI validation workflow.

No database migration, login endpoint, AI API, or production deployment has been performed yet. GitHub Actions validation was queued/in progress at the time of this audit; do not treat typecheck, lint, or build as passed until the workflow reports success.
