# BotNexa / Remsy Project Instructions

## Progress reporting
- After each completed work unit, update `progress.html` on the active feature branch with the latest truthful project report.
- Whenever the user writes `report`, provide the report in simple Roman Urdu using exactly these headings and order:
  - 📊 Total progress: __% mukammal
  - 🟢 Ho gaya: (verified completed work only)
  - 🟡 Abhi ho raha hai: (work currently underway; if no execution is active, say "Filhal koi kaam run nahi ho raha")
  - 🔴 Baqi hai: (website completion tasks in priority order)
  - 👉 Mujhe kya karna hai: (specific user action, or "Kuch nahi")
- Keep the same report in `progress.html`. Use the same percentage and task lists in the file and chat report.
- Calculate percentage conservatively from the actual scope and verified work. Do not inflate estimates or treat tests, plans, or documentation as completed product features.
- Never list untested, unverified, merely drafted, or planned work under "Ho gaya". Label it as in progress, pending verification, or remaining.
- `progress.html` must be mobile-responsive, include a clearly labeled progress bar, and use animated RGB color-changing text for headings. Keep contrast and readability high.
- Update the report after each meaningful completed work unit; do not fabricate ongoing background activity.

## Safe engineering and release rules
- Do not merge pull requests, deploy/publish, run production migrations, change production secrets, mutate customer data, spend money, or enable paid infrastructure without the user's explicit approval.
- Keep feature work isolated on the active feature branch and preserve draft PR status unless explicitly authorized otherwise.
- Test changes and report exact outcomes. Never claim a feature is complete unless it has been implemented and appropriately tested.
- Distinguish local/CI tests from deployed preview runtime validation and production verification.
- Do not silently migrate browser-local data to cloud storage; provide a deliberate, user-approved migration flow.
- Keep tenant isolation, authentication, authorization, and safe failure behavior as release requirements.
- User-facing assistant identity is exactly "Remsy". Do not rename internal API paths or identifiers blindly.
- Prefer legitimate free/open-source/free-tier options where practical; do not promise unlimited free service.

## Current checkpoint (2026-12-29)
- Active repository: `mfiqoo-sketch/botnexa`.
- Active draft PR: #262, branch `remsy-website-scan-handler-tests-sync`.
- Latest verified engineering baseline: `696fcbe91f0ea7b242ae60b6438312e53b705439`; 440 tests passed, 0 failed; Workers AI provider tests: 17 passed, 0 failed (run #52574793296).
- Reporting instructions and the mobile `progress.html` dashboard were added on this branch. CI run #52576956095 passed all 19 workflow steps, including the dashboard checks.
- Keep `progress.html` synchronized with the same conservative Roman Urdu report shown in chat; the current report estimates 20% overall completion.
- Website scan imports remain draft-only and are not connected to live chat retrieval.
- AI Studio workspace data remains browser-local; authenticated cloud account/session integration and a deliberate migration flow are not complete.
- The isolated preview deployment workflow is manually gated on the active `remsy-website-scan-handler-tests-sync` branch and still requires `confirm_preview_deploy=true`; no deployment was triggered. Latest CI run #52578747534 passed all 19 workflow steps, including the two new website scan oversized-response body cancellation regression tests.
- The oversized-response implementation cancels the response body when Content-Length exceeds 1 MB or streamed bytes exceed the 1 MB cap. Both regression tests are now CI-verified.
- Cloudflare deployed-preview runtime validation, DNS/private-address behavior proof, and Android Chrome validation remain outstanding.
- No preview or production deployment, production D1 migration, secret change, customer-data mutation, or PR merge has been performed.
- Latest CI-verified commit at this checkpoint: `bf4c64f43e41ca92197cea5bb472df5c471f6583`; report-only documentation updates may follow and require a fresh CI check.
