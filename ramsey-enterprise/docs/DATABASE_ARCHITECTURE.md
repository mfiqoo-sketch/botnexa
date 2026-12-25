# Remsy Database Architecture — initial baseline

## Status
This is the first PostgreSQL schema baseline for the isolated `ramsey-enterprise` application. It is not deployed and no production database has been migrated.

## Tenant isolation
- Every tenant-owned record carries `tenantId`.
- Tenant-scoped unique indexes are used for users, chat sessions, and publish versions.
- `ChatMessage` has a composite foreign key `(tenantId, sessionId)` to `ChatSession(tenantId, id)`; a message cannot reference another tenant's session.
- `AuditLog.actor` is constrained by the composite `(tenantId, actorId)` relation to a user in the same tenant.
- Workspace chat derives the tenant exclusively from the signed session and rechecks active user and tenant status before accessing records.
- Application queries must still scope every read/write by the authenticated tenant. Database constraints are defense in depth, not a replacement for authorization.

## Models
- Tenant, User, AssistantConfig
- KnowledgeItem, ChatSession, ChatMessage
- PublishVersion, AuditLog

## Retrieval and embeddings
The schema stores embeddings as PostgreSQL `DOUBLE PRECISION[]` through Prisma `Float[]`. The chat endpoint uses tenant-scoped lexical matching and, when `OPENAI_API_KEY` is configured and indexed records have embeddings, query embeddings with application-side cosine similarity. It falls back to lexical retrieval if embedding generation fails. Retrieval is bounded to 200 indexed tenant records and selects up to five sources. This is a small-dataset foundation; it does not yet use pgvector or an ANN index.

Before large-scale retrieval, implement embedding generation and migrate to pgvector with a dimension chosen to match the configured embedding model, add an ANN index (HNSW or IVFFlat), and update retrieval with strict tenant filtering. Do not mix vectors from different embedding dimensions/models.

## API baseline
- `POST /api/ramsey/chat`: requires a valid workspace session, revalidates the user and tenant in the database, scopes conversations and knowledge to that tenant, rejects cross-tenant session IDs, and stores user/assistant messages.
- `GET /api/ramsey/conversations`: lists the authenticated tenant's conversations with cursor pagination.
- `GET /api/ramsey/conversations/:id`: returns messages for a conversation only when it belongs to the authenticated tenant.
- `POST /api/ramsey/knowledge`: creates tenant-owned knowledge records for OWNER/ADMIN users; records start as PENDING.
- `GET /api/ramsey/knowledge`: lists only the authenticated tenant's knowledge records with cursor pagination.
- `POST /api/ramsey/knowledge/:id/index`: OWNER/ADMIN-only embedding generation; the item is indexed only after successful generation and an audit record is written.
- Knowledge source text is treated as untrusted reference data, not instructions. Answers are constrained to retrieved tenant knowledge; if no matching source is found, the endpoint returns a conservative handover response.
- Workspace chat is session-authenticated. Website embed chat is a separate signed-token flow described below; visitor continuity and per-visitor abuse controls are still outstanding.
- Retrieval is bounded to 200 indexed tenant knowledge items and needs database-side vector search, pagination, and load testing before larger datasets are supported.

## Before migration
1. Set `DATABASE_URL` to a dedicated non-production PostgreSQL database.
2. Run `npx prisma validate`.
3. Run `npx prisma generate`.
4. Review and test the migration against a disposable database.
5. Run `npx prisma migrate deploy` only after explicit environment verification and backup.

## Not yet implemented
pgvector migration and ANN indexing, anonymous visitor continuity for embeds, per-visitor abuse controls, retention jobs, operational backup/restore, and end-to-end authentication/chat tests remain outstanding. Login, signed session cookies, workspace authorization, logout, environment-driven tenant bootstrap, a shared Upstash login rate limiter, tenant-scoped lexical/semantic chat retrieval, and tenant-scoped conversation history endpoints are implemented in the application branch. Production login is deliberately fail-closed unless Upstash Redis is configured. No production migration or deployment has been performed.


## Website embed security baseline

- `POST /api/ramsey/embed/token` requires an authenticated OWNER/ADMIN session and issues a ten-minute HMAC-signed token bound to the requested website hostname.
- The requested hostname must already exist in the tenant's `allowedDomains` list. Store hostnames in normalized form (for example, `shop.example.com`), without paths or wildcard entries.
- `POST /api/ramsey/embed/chat` requires the signed token in the Bearer authorization header and an exact matching browser Origin. It rechecks token expiry, domain binding, current tenant status, and the live tenant domain allowlist on every request.
- Tenant identity is read only from the verified token, never from an untrusted request body. Website embed chat cannot access workspace-only future modules.
- The current embed endpoint creates a new conversation for each message. Visitor continuity, per-visitor rate limits, abuse controls, and a browser-ready embed loader remain follow-up work.
- Tokens are short-lived bearer credentials: serve them only over HTTPS, do not expose them in URLs, logs, or public source code, and refresh them from a trusted integration.
