# REMSY Fault Status — Live Project Ledger

Last updated: 2026-12-22
Branch: main

## Status rules
- GREEN: fix is implemented, deployed, and passed a real test on the live website.
- YELLOW: code has been changed or investigation is active, but live verification is still pending.
- RED: the fault is still present, the fix failed, or the required real-world test has not passed.

## Current status

| Area | Status | Evidence / next verification |
|---|---|---|
| Send button must not navigate or reload the homepage | YELLOW | Added a guarded popstate handler so unrelated history events cannot close the chat; live Android message-send test is still required. |
| Assistant close/back must not navigate away when manually closing | YELLOW | Replaced the manual `history.back()` call with a same-page history-state replacement. Test close button and Android Back separately. |
| AI request routing | GREEN (automated) / YELLOW (live) | Updated static-hosting assertion passes; website publish workflow run #397 succeeded. Real browser POST/reply still needs live confirmation. |
| Mocked AI request/response test | GREEN | Automated Worker test confirms an allowed chat request reaches the provider adapter and returns the mocked reply. |
| Real OpenRouter AI reply | RED | No successful live user-message / AI-reply exchange has been verified yet. A configured key or health check is not proof of a working model response. |
| Actual face/avatar removal in chat | YELLOW | Added final chat-only CSS to hide face images and use the red/black AI mark. Verify on the live mobile popup. |
| Premium red/black REMSY popup | YELLOW | Added chat-only visual overrides; visual acceptance on the user's phone is pending. |
| Android Back behavior | YELLOW | popstate now closes REMSY only when its own history entry is being left; physical-device test remains required. |
| GitHub validation suite | GREEN | Validate BotNexa run #786 completed successfully after updating the stale static-hosting test. |
| Homepage layout and content | GREEN | No homepage content/layout redesign was included in this repair commit; only assistant launcher/widget styling was scoped. |

## Verification rule
Never promote a YELLOW or RED item to GREEN based only on a successful GitHub commit, workflow run, key-presence check, or API health endpoint. GREEN requires a live test of the exact feature.

## Latest repair commit
- Repair commit: 83df1c158ccae16936c1f58a97e97b71f068b47c
- Change: guard the popstate listener with REMSY history-entry state, preventing unrelated browser history events from closing the assistant.
- Previous repair commit: 82a95d086c0d1b66b86dd81d53e658eda2d4113a
- Latest validation/test commit: 030986cdbb15b44cf03e339c78bf7d1b89d5c82b
- File changed: `public/index.html`
- Changes: submit navigation guard, safer close/history behavior, explicit Worker API routing, clearer 503 diagnostics, no-store API fetch, and assistant-only red/black styling.
