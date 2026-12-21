# Emmy Fault Status — Live Project Ledger

Last updated: 2026-12-22
Branch: main

## Status rules
- GREEN: fix is implemented, deployed, and passed a real test on the live website.
- YELLOW: code has been changed or investigation is active, but live verification is still pending.
- RED: the fault is still present, the fix failed, or the required real-world test has not passed.

## Current status

| Area | Status | Evidence / next verification |
|---|---|---|
| Send button must not navigate or reload the homepage | YELLOW | Added a capture-phase submit prevention guard. Test by sending a message on the live site. |
| Assistant close/back must not navigate away when manually closing | YELLOW | Replaced the manual `history.back()` call with a same-page history-state replacement. Test close button and Android Back separately. |
| AI request routing | YELLOW | Frontend now explicitly targets the Cloudflare Worker on non-Worker hosts and uses no-store CORS fetch settings. Confirm the deployed page host and test a real POST reply. |
| Real OpenRouter AI reply | RED | No successful live user-message / AI-reply exchange has been verified yet. A configured key or health check is not proof of a working model response. |
| Actual face/avatar removal in chat | YELLOW | Added final chat-only CSS to hide face images and use the red/black AI mark. Verify on the live mobile popup. |
| Premium red/black Emmy popup | YELLOW | Added chat-only visual overrides; visual acceptance on the user's phone is pending. |
| Android Back behavior | YELLOW | History handling changed; physical-device test remains required. |
| Homepage layout and content | GREEN | No homepage content/layout redesign was included in this repair commit; only assistant launcher/widget styling was scoped. |

## Verification rule
Never promote a YELLOW or RED item to GREEN based only on a successful GitHub commit, workflow run, key-presence check, or API health endpoint. GREEN requires a live test of the exact feature.

## Latest repair commit
- Commit: 82a95d086c0d1b66b86dd81d53e658eda2d4113a
- File changed: `public/index.html`
- Changes: submit navigation guard, safer close/history behavior, explicit Worker API routing, clearer 503 diagnostics, no-store API fetch, and assistant-only red/black styling.
