# BotNexa Worker Preview Safety Runbook

Status: safety gates documented; automatic Preview deployments observed but not approved for use. This document does not authorize a Worker deployment or change Cloudflare resources.

## Purpose

Provide a safe path for future Program 01 Admin verification using an isolated Cloudflare Worker Preview, without exposing production Admin credentials or production D1 data.

## Repository configuration evidence

The current `wrangler.jsonc` declares separate resources:

| Binding | Production | Preview |
|---|---|---|
| D1 | `botnexa-db` | `botnexa-preview-db` |
| Chat rate-limit namespace | `1001` | `1002` |
| Admin login rate-limit namespace | `1003` | `1004` |

GitHub validation runs [51579842189](https://github.com/mfiqoo-sketch/botnexa/actions/runs/51579842189) and [51580363276](https://github.com/mfiqoo-sketch/botnexa/actions/runs/51580363276) passed the repository-level checks for distinct production/Preview D1 IDs, database names, and rate-limit namespaces. The Worker deployment workflow pins Wrangler 4.176.0, above the 4.135.0 minimum previously recorded for Worker Preview support.

**These are repository and CI checks only. They do not prove the runtime bindings, environment variables, Access policies, or secrets of a deployed Preview.**

## Automatic Preview builds currently observed

Cloudflare's GitHub integration reported successful automatic Preview builds for:

- [PR #254 — eight primary and four Quick Access workspace tools](https://github.com/mfiqoo-sketch/botnexa/pull/254)
- [PR #255 — Production deployment trigger guard](https://github.com/mfiqoo-sketch/botnexa/pull/255)
- [PR #256 — Admin D1 error handling and persistence tests](https://github.com/mfiqoo-sketch/botnexa/pull/256)

Treat every automatic Preview from these branches as **unverified**. Do not use or share its URL until every gate below is independently confirmed.

## Hard safety gates — all required before using a Preview

1. Confirm the Cloudflare account has Worker Previews enabled for this Worker and identify the exact Preview hostname.
2. Protect that Preview hostname with Cloudflare Access before use or sharing. A noindex header is not access control; do not assume an opaque URL is private.
3. Configure Preview-only `ADMIN_USERNAME` and `ADMIN_PASSWORD` in Cloudflare's Preview settings. Never copy Production values. Never place secret values in this repository, workflow YAML, logs, pull request comments, or chat.
4. Confirm the deployed Preview's `BOTNEXA_DB` binding points only to `botnexa-preview-db`, not `botnexa-db`.
5. Confirm the deployed Preview uses chat namespace `1002` and Admin namespace `1004`, distinct from Production namespaces `1001` and `1003`.
6. Confirm any Preview-specific environment variables and secrets are configured independently of Production.
7. Confirm the deployment identity has only the Cloudflare permissions needed for the Preview operation.
8. Record the Preview branch, commit SHA, hostname, and the evidence used to verify each gate. Do not record credentials, cookies, tokens, or personal data.

If any gate is unknown or fails, do not use or share the Preview. Do not fall back to a Version URL; Version URLs can use Production resources.

## Program 01 verification plan — only after all gates pass

1. Open the protected Preview login page over HTTPS.
2. Authenticate only with the Preview-only Admin account.
3. Create or select a disposable test business in Preview D1.
4. Save a profile using clearly synthetic test data, reload it, and compare the business name and every profile field.
5. Pause the disposable test business, reload the business list, and confirm the inactive state.
6. Resume it, reload again, and confirm the active state.
7. Confirm the test used Preview D1 and did not modify Production D1.
8. Save sanitized evidence: Preview URL, commit SHA, timestamps, and pass/fail outcomes. Never save credentials, session cookies, or customer data.
9. Remove disposable Preview records using a reviewed Preview-only procedure.

PR #256 adds Worker-level tests for D1 failures and profile/status persistence round trips using synthetic D1-compatible test doubles. Those tests are useful regression coverage but are **not** a substitute for the live Preview procedure above.

## Production deployment guard

At the time of this runbook update, main still contains the Production Worker workflow's manual `workflow_dispatch` trigger. PR #255 proposes removing that trigger and removing the workflow file itself from the `push.paths` filter. Its CI passed, and the PR did not dispatch a Production deployment; it remains Draft and unmerged.

Even after PR #255 is merged, matching Worker source, public asset, account-security, or Wrangler configuration changes pushed to `main` can still trigger Production deployment. Review the changed-file list before merging any PR that touches those paths.

## Current blockers

- Cloudflare Access protection for the automatic Preview hostnames has not been independently confirmed.
- Preview-only Admin credentials have not been configured or verified for those automatic Previews.
- Deployed Preview D1 and rate-limit bindings have not been independently verified at runtime.
- No live authenticated Admin save/reload or pause/resume against Preview D1 has been performed.
- No evidence currently proves that Production D1 remained untouched by any future Preview operation; this must be verified as part of the live test.

## Release rule

This runbook is documentation only. It does not authorize production deployment, production D1 migration, changing production secrets, merging PRs, enabling a public Preview, or using an automatically created Preview before all safety gates are verified.
