# RAMSEY Database Architecture — initial baseline

## Status
This is the first PostgreSQL schema baseline for the isolated `ramsey-enterprise` application. It is not deployed and no production database has been migrated.

## Tenant isolation
- Every tenant-owned record carries `tenantId`.
- Tenant-scoped unique indexes are used for users, chat sessions, and publish versions.
- `ChatMessage` has a composite foreign key `(tenantId, sessionId)` to `ChatSession(tenantId, id)`; a message cannot reference another tenant's session.
- `AuditLog.actor` is constrained by the composite `(tenantId, actorId)` relation to a user in the same tenant.
- Application queries must still scope every read/write by the authenticated tenant. Database constraints are defense in depth, not a replacement for authorization.

## Models
- Tenant, User, AssistantConfig
- KnowledgeItem, ChatSession, ChatMessage
- PublishVersion, AuditLog

## Embeddings
The initial schema uses PostgreSQL `DOUBLE PRECISION[]` through Prisma `Float[]`. This is compatible with the current code's array-based cosine similarity, but it does not provide pgvector operators or ANN indexes. Before large-scale retrieval, migrate to pgvector with a dimension chosen to match the configured embedding model, add an ANN index (HNSW or IVFFlat), and update the retrieval implementation. Do not mix vectors from different embedding dimensions/models.

## Before migration
1. Set `DATABASE_URL` to a dedicated non-production PostgreSQL database.
2. Run `npx prisma validate`.
3. Run `npx prisma generate`.
4. Review and test the migration against a disposable database.
5. Run `npx prisma migrate deploy` only after explicit environment verification and backup.

## Not yet implemented
Domain-bound embed token, pgvector migration, retention jobs, operational backup/restore, and end-to-end authentication tests. Login, signed session cookies, workspace authorization, logout, environment-driven tenant bootstrap, and a shared Upstash login rate limiter are implemented in the application branch. Production login is deliberately fail-closed unless Upstash Redis is configured. No production migration or deployment has been performed.
