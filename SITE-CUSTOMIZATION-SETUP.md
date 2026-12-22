# BotNexa global customization setup

The Super Admin customization panel is protected by the existing BotNexa admin session.

- Admin page: `/admin/customization`
- Admin API: `/admin/api/site-settings`
- Only a valid BotNexa admin session can read or save global settings.
- The database stores one global settings record; business members and public visitors have no route to edit it.
- Settings include theme, accent colour, button style, animation preference, chat popup layout, logo URL placeholder, and REMSY's global language/instruction defaults.

## Database migration

The panel requires the `site_settings` table. The migration is additive and does not modify existing business, conversation, message, account, or secret data.

1. First apply `site-settings-migration.sql` to `botnexa-preview-db` in Cloudflare D1 Console.
2. Verify with:

```sql
SELECT name, type
FROM sqlite_master
WHERE type = 'table' AND name = 'site_settings';
```

3. Test the Preview Worker admin login and save/read settings before any production migration.
4. Only after preview validation, apply the same migration to `botnexa-db` (production).

Do not run the migration against production before preview verification. Do not share admin credentials or session cookies.

## Current scope

The panel currently saves global settings securely. Applying every saved visual setting to the public homepage, uploading a logo file, and adding a live preview are separate follow-up implementation tasks. Do not represent those features as active until they are implemented and tested.
