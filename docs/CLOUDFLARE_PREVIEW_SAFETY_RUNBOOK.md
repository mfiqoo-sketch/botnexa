# BotNexa Worker Preview Safety Runbook

Status: preparation and deployment-observation only. This document does not authorize a Worker deployment or change Cloudflare resources.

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

The repository's current Wrangler configuration separates these D1 and rate-limit bindings. Keep those IDs distinct. This is repository configuration evidence only; it does not prove the runtime bindings of an automatically created Preview.

## Hard safety gates — all required before intentionally enabling or using a Preview

1. Confirm the Cloudflare account has Worker Previews enabled for this Worker and that a Preview URL host is intentionally enabled.
2. Protect Preview URLs with Cloudflare Access before deployment or sharing. Worker Preview URLs may be public by default; a noindex header is not access control.
3. Configure Preview-only `ADMIN_USERNAME` and `ADMIN_PASSWORD` in Cloudflare's Preview settings. Do not copy production values. Never place secret values in this repository, workflow YAML, logs, pull request comments, or chat.
4. Confirm the Preview D1 binding points only to `botnexa-preview-db`. Never run schema migrations against `botnexa-db` as part of Preview setup.
5. Confirm both Preview rate-limit namespaces are distinct from production namespaces.
6. Confirm the repository's Wrangler dependency/CLI is at least 4.135.0, the minimum for Worker Previews.
7. Confirm the deployment identity has only the Cloudflare permissions needed for the Preview operation.

If any gate is unknown or fails, do not use or share the Preview. Do not fall back to a Version URL: Version URLs use production resources.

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

## Observed automated Preview deployments

Cloudflare's GitHub integration reported automatic Preview deployments for these pull-request commits:

- PR #248: `a653b88ca461260955a35de49a0ed3e1f80e33d2`
- PR #249: earlier head `7a12698` (the PR later received a workflow-only safety correction)
- PR #250: `e330df48b89be85737c4e6c2d7d6555eaf87b7a5`

These were not intentional deployments initiated under this runbook's gates.

- Treat all automatically created Previews as unverified and do not use or share them.
- Cloudflare Access protection has not been independently confirmed.
- Preview-only Admin credentials have not been independently confirmed.
- The Wrangler configuration separates Preview D1 and rate-limit namespaces, but that alone does not establish that a deployed Preview has the expected runtime bindings or secrets.
- Do not perform Admin/D1 round-trip tests until all gates above are verified.

## Production deployment workflow guard

PR #249's latest reviewed workflow revision removes the manual `workflow_dispatch` trigger and removes the workflow file itself from the `push.paths` list. This prevents a workflow-only edit from triggering the Production deployment workflow. Matching Worker source, public asset, account-security, or Wrangler configuration changes pushed to `main` can still trigger Production deployment. This repository change is a workflow guard only; it does not prove Cloudflare Preview security and does not authorize merging or deployment.

## Cleanup

After verification, remove disposable test records from Preview D1 using a reviewed Preview-only procedure. Keep the Preview protected while it exists. Delete or disable the Preview when it is no longer needed, using an authorized Cloudflare control.

## Current blockers

- Access protection for automatically created PR #248, #249, and #250 Previews has not been independently verified.
- Preview-only Admin credentials have not been configured or verified for those automatic Previews.
- Runtime Preview bindings have not been independently verified for those automatic Previews.
- No live Admin/D1 round-trip has been performed.

## Release rule

This runbook is documentation only. It does not authorize production deployment, production D1 migration, changing production secrets, merging PRs, enabling a public Preview, or using an automatically created Preview before its safety gates are verified.
