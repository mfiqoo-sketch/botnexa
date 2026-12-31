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
- Active draft PR: #266, branch `remsy-website-scan-handler-tests-sync`; PR #262 is closed as superseded.
- PR #266 targets `remsy-website-knowledge-import`, is 0 commits behind its base, currently mergeable, draft, and unmerged.
- Latest code commit: `29d5a1d07c5547f3f156485b2fd697a904b17ac4`; CI run #52582022290 passed all 19 substantive validation steps.
- Documentation checkpoint commit `403c24c6cb43ae9a92ad666df79bb3e92ec8995e` was also followed by successful CI run #52582162506; all 19 substantive validation steps passed.
- Earlier engineering baseline: 440 tests passed, 0 failed; Workers AI provider tests: 17 passed, 0 failed (run #52574793296).
- Website scan imports remain draft-only and are not connected to live chat retrieval.
- AI Studio workspace data remains browser-local; authenticated cloud account/session integration and a deliberate migration flow are not complete.
- Cloudflare preview Worker/D1 runtime validation and DNS/private-address behavior proof remain outstanding. A Cloudflare PR build status previously reported "Building / Not deployed yet"; this is not proof of a working preview.
- Android Chrome validation and final security review remain outstanding.
- No preview or production deployment, production D1 migration, secret change, customer-data mutation, or PR merge has been performed.
- Overall project completion remains conservatively estimated at 20%; CI validation and documentation are not counted as completed product features.

## Verified follow-up (2026-12-29)
- AI Studio request-body guard now cancels the unread request stream when a numeric Content-Length declares a body larger than the 1 MiB limit.
- Regression test covers both POST create and PUT update paths and asserts HTTP 413, stream cancellation, and no D1 batch writes.
- CI run #52582022290 passed all 19 substantive validation steps on code commit `29d5a1d07c5547f3f156485b2fd697a904b17ac4`.
- The documentation checkpoint commit `403c24c6cb43ae9a92ad666df79bb3e92ec8995e` passed CI run #52582162506.
## Verified repository recheck (2026-12-31)
- Rechecked the connected GitHub repository and open pull requests on 2026-12-31; PR #266 remains the newest active draft feature PR for the website-scan/AI Studio hardening work.
- PR #266 head is `4aec8a947d6994c1a502b7aaea5e4bc210a635ce`; base is `02947c136d47e97d020d5c96cfdd7199c18ceea4`; GitHub reports it mergeable and clean, with no merge or deployment performed.
- GitHub Actions workflow run #52582333969 (`Validate BotNexa`) completed successfully for the current PR head. This confirms the configured validation workflow only; it does not prove deployed Worker/D1 runtime behavior, Android device QA, or production readiness.
- No new repository commit was observed during this recheck before this documentation checkpoint. Website imports remain draft-only and not connected to live chat retrieval; Preview Worker/D1 and DNS/private-address runtime proof, account/cloud persistence completion, Android Chrome QA, and final security review remain release gates.
