# REMSY Identity Migration

Status: implementation changes prepared on `chore/remsy-identity`; not deployed.

## Canonical identity
The BotNexa customer-facing AI assistant name is **REMSY** (R-E-M-S-Y). The exact display spelling is uppercase REMSY.

## Scope updated in this change
- Main assistant page and assistant copy.
- Cloudflare Worker system prompt and admin labels.
- Workspace shortcut identifiers and labels.
- Legacy public workspace copy.
- PWA service-worker cache asset references.
- Assistant UI contract tests.
- Existing assistant repair/status documents, renamed to remove the retired name.
- Assistant avatar asset filename and accessible label.

## Acceptance checks required before release
- Search all tracked repository files for retired assistant names and inconsistent spellings.
- Run the complete existing Node test suite and build/validation workflows.
- Confirm all PWA cache URLs resolve and force cache version changes where required.
- Verify main site, workspace, public legacy routes, Admin, and Worker responses.
- Verify Android Chrome UI and chat behavior on a real device where available.
- Verify no existing API, tenant isolation, database, authentication, or customer features regress.

## Release status
This branch is not deployed. No live completion claim is made until CI, review, deployment, and runtime checks pass.
