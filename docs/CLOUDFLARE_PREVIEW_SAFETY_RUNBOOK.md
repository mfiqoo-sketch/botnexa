# BotNexa Worker Preview Safety Runbook

Status: preparation only. This document does not deploy a Worker or change Cloudflare resources.

## Purpose

Provide an isolated Cloudflare Worker Preview for Program 01 Admin verification without using production D1 data or production Admin credentials.

## Verified repository configuration

- Worker name: `botnexa-api`
- Production D1 binding: `BOTNEXA_DB` -> `botnexa-db`
- Preview D1 binding: `BOTNEXA_DB` -> `botnexa-preview-db`
- Production chat limiter namespace: `1001`
- Preview chat limiter namespace: `1002`
- Production Admin limiter namespace: `1003`
- Preview Admin limiter namespace: `1004`

The repository's current Wrangler configuration already separates these D1 and rate-limit bindings. Keep those IDs distinct.

## Hard safety gates — all required before any Preview deployment

1. Confirm the Cloudflare account has Worker Previews enabled for this Worker and that a Preview URL host is intentionally enabled.
2. Protect Preview URLs with Cloudflare Access before deployment or sharing. Worker Preview URLs are public by default; a noindex header is not access control.
3. Configure Preview-only `ADMIN_USERNAME` and `ADMIN_PASSWORD` in Cloudflare's Preview settings. Do not copy production values. Never place secret values in this repository, workflow YAML, logs, pull request comments, or chat.
4. Confirm the Preview D1 binding points only to `botnexa-preview-db`. Never run schema migrations against `botnexa-db` as part of Preview setup.
5. Confirm both Preview rate-limit namespaces are distinct from production namespaces.
6. Confirm the repository's Wrangler dependency/CLI is at least 4.135.0, the minimum for Worker Previews.
7. Confirm the deployment identity has only the Cloudflare permissions needed for the Preview operation.

If any gate is unknown or fails, stop. Do not deploy a public Preview and do not fall back to a Version URL: Version URLs use production resources.

## Deployment procedure (only after all gates pass)

Run from the feature branch, never from `main`:

```sh
npx wrangler --version
npx wrangler preview --config wrangler.jsonc
```

Use the Preview URL returned by Wrangler only after Cloudflare Access protection is confirmed. Do not use `wrangler deploy` for this procedure.

## Program 01 verification plan

After the protected Preview is available:

1. Confirm the Preview login page loads over HTTPS.
2. Authenticate using the Preview-only Admin account.
3. Create or select a disposable test business in Preview D1 only.
4. Save a profile with clearly synthetic test data, reload it, and compare every saved field.
5. Pause the disposable test business, reload the list, and confirm the inactive state.
6. Resume it, reload again, and confirm the active state.
7. Confirm the production D1 database was not modified.
8. Record Preview URL, commit SHA, test outcomes, and sanitized evidence. Never record credentials, session cookies, or personal data.

## Cleanup

After verification, remove disposable test records from Preview D1 using a reviewed Preview-only procedure. Keep the Preview protected while it exists. Delete the Preview when it is no longer needed.

## Current blockers

- Cloudflare Preview access protection has not been independently verified.
- Preview-only Admin credentials have not been configured or verified.
- No Preview deployment has been run from this branch.
- No live Admin/D1 round-trip has been performed.

## Release rule

This runbook is documentation only. It does not authorize production deployment, production D1 migration, changing production secrets, merging PRs, or enabling a public Preview.
