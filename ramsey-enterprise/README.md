# RAMSEY AI — BOTNEXA Enterprise Platform

This is the isolated Next.js application foundation for the RAMSEY AI enterprise platform.

## Requirements

- Node.js 20 or later
- PostgreSQL
- OpenAI API key for AI and embeddings

## Local setup

1. Copy `.env.example` to `.env`.
2. Set `DATABASE_URL`, `AUTH_SECRET`, and `OPENAI_API_KEY`.
3. Install dependencies with `npm install`.
4. Generate Prisma Client with `npm run prisma:generate`.
5. Apply reviewed migrations with `npm run prisma:migrate:deploy`.
6. Run `npm run typecheck`, `npm run lint`, and `npm run build`.

Do not run production migrations until the target database and migration plan have been reviewed.

## Architecture guardrails

- Every tenant-owned record and query must be scoped to the authenticated tenant.
- Never accept a trusted tenant identifier directly from an untrusted browser payload.
- Never invent product prices, availability, policies, or stock.
- Scheduled roadmap features remain disabled unless explicitly implemented, tested, and enabled.
- Keep the legacy BotNexa Worker deployment separate from this application.
