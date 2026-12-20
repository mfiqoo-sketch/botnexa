# BotNexa Preview D1 setup

This procedure is for the isolated **preview** database only. Do not select `botnexa-db` (production).

## 1. Open the preview database

1. Open the Cloudflare dashboard.
2. Go to **Workers & Pages → D1 SQL Database**.
3. Select **botnexa-preview-db** (database ID: `f63b3fd2-a41a-4ee8-99c8-12478b6c0dc3`).
4. Open its **Console**.

## 2. Check for existing cross-business message records

Run this query first:

```sql
SELECT m.id, m.business_id, m.conversation_id
FROM messages m
LEFT JOIN conversations c
  ON c.id = m.conversation_id AND c.business_id = m.business_id
WHERE c.id IS NULL;
```

Continue only if the query returns **zero rows**. If it returns any rows, stop and investigate; do not apply the tenant-integrity migration yet.

## 3. Apply the three core migrations in order

Open each file in this repository, copy its complete SQL, and run it in the preview database Console. Wait for success before moving to the next file.

1. [schema.sql](../blob/setup/wrangler-production-config/schema.sql)
2. [business-profile-migration.sql](../blob/setup/wrangler-production-config/business-profile-migration.sql)
3. [tenant-integrity-migration.sql](../blob/setup/wrangler-production-config/tenant-integrity-migration.sql)

These create the business, conversation, message, business-profile tables and tenant-isolation triggers. The migrations use `IF NOT EXISTS` for safe repeat creation of these objects.

## 4. Verify the preview schema

Run:

```sql
SELECT name, type
FROM sqlite_master
WHERE type IN ('table', 'trigger')
  AND name NOT LIKE 'sqlite_%'
ORDER BY type, name;
```

Confirm that the core tables and three tenant-integrity triggers are listed.

## Safety exclusions

- Never select the production database for these steps.
- Do **not** run `account-foundation-migration.sql`; customer registration and account authentication are not part of this setup.
- This guide does not deploy the Worker or alter Cloudflare secrets.
- After setup, test preview admin login and AI chat before considering any production release.
