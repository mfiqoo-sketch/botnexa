# RAMSEY Database Architecture — initial baseline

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
The initial schema stores embeddings as PostgreSQL `DOUBLE PRECISION[]` through Prisma `Float[]`, but the current chat endpoint does not yet use embeddings. Its first retrieval implementation uses tenant-scoped lexical matching over indexed knowledge records and returns a handover response when no matching records exist. This is a conservative foundation, not semantic RAG and not suitable as a final retrieval system for large knowledge collections.

Before large-scale retrieval, implement embedding generation and migrate to pgvector with a dimension chosen to match the configured embedding model, add an ANN index (HNSW or IVFFlat), and update retrieval with strict tenant filtering. Do not mix vectors from different embedding dimensions/models.

## API baseline
- `POST /api/ramsey/chat`: requires a valid workspace session, revalidates the user and tenant in the database, scopes conversations and knowledge to that tenant, rejects cross-tenant session IDs, and stores user/assistant messages.
- `POST /api/ramsey/knowledge`: creates tenant-owned knowledge records for OWNER/ADMIN users; records start as PENDING.
- `GET /api/ramsey/knowledge`: lists only the authenticated tenant's knowledge records with cursor pagination.
- `POST /api/ramsey/knowledge/:id/index`: OWNER/ADMIN-only embedding generation; the item is indexed only after successful generation and an audit record is written.
- Knowledge source text is treated as untrusted reference data, not instructions. Answers are constrained to retrieved tenant knowledge; if no matching source is found, the endpoint returns a conservative handover response.
- This endpoint is workspace-session only. Website embed tokens, anonymous visitor sessions, domain allowlists, and embed-origin verification are not implemented.
- The current lexical retrieval uses a bounded query over up to 200 indexed tenant knowledge items. It needs pagination/semantic retrieval before larger datasets are supported.

## Before migration
1. Set `DATABASE_URL` to a dedicated non-production PostgreSQL database.
2. Run `npx prisma validate`.
3. Run `npx prisma generate`.
4. Review and test the migration against a disposable database.
5. Run `npx prisma migrate deploy` only after explicit environment verification and backup.

## Not yet implemented
Domain-bound embed tokens, anonymous embed sessions, pgvector migration, semantic retrieval, knowledge ingestion and indexing pipeline, retention jobs, operational backup/restore, and end-to-end authentication/chat tests. Login, signed session cookies, workspace authorization, logout, environment-driven tenant bootstrap, a shared Upstash login rate limiter, and the initial authenticated tenant-scoped chat API are implemented in the application branch. Production login is deliberately fail-closed unless Upstash Redis is configured. No production migration or deployment has been performed.
