# BotNexa Realtime Voice — Preview Deployment Notes

This branch adds a Realtime voice path without changing the production `main` branch.

## What is implemented in this branch

- `POST /api/voice/session`: creates a short-lived Realtime client secret on the Worker. The permanent API key stays server-side.
- `POST /api/voice/transcribe`: accepts a short browser audio recording and returns original-language transcription plus detected language metadata.
- The homepage uses `MediaRecorder` for dictation and WebRTC for Live Talk, replacing the browser's fixed `ur-PK` SpeechRecognition session.
- Live Talk uses server-side turn detection and Realtime audio playback, avoiding repeated browser SpeechRecognition restarts and their associated system tones.
- Live Talk transcripts are saved to the browser's existing local chat history. Existing typed chat remains on the current OpenRouter endpoint.

## Required Cloudflare secret

The Worker already uses `OPENROUTER_API_KEY` for text chat. This voice integration additionally expects:

- `OPENAI_API_KEY` — a server-side Cloudflare Worker secret with access to the OpenAI Realtime and Audio APIs.

Set it only in Cloudflare Dashboard → Workers & Pages → `botnexa-api` → Settings → Variables and Secrets → Add → Secret. Do not put this key in GitHub, `index.html`, browser storage, or a chat message.

Do not deploy the branch to Production until the secret is configured and the Preview deployment has passed its tests. The repository's current production Worker remains unchanged until a reviewed merge to `main`.

## Preview verification checklist

1. Confirm the branch Preview Worker has its own preview D1 database and rate-limit namespace.
2. Add `OPENAI_API_KEY` to Preview secrets only for the preview environment first.
3. Confirm `GET /api/health` reports the Preview database as connected.
4. Confirm `POST /api/voice/session` returns a short-lived client secret; never log or persist its value.
5. Test English and Pakistani Urdu dictation separately, then test switching languages in one Live Talk session.
6. Verify Urdu is displayed in Urdu script and English remains in Latin script.
7. Verify Emmy's Urdu and English speech, microphone echo cancellation, call end/reconnect, and absence of app-generated transition beeps.
8. Check mobile Chrome and desktop browsers.
9. Check rate limiting, request-size limits, and that audio bytes are not stored in D1 or logged.
10. Verify existing typed chat, business profile context, admin and account flows still pass.

## Important limits

- A working Realtime voice session requires an active OpenAI API account/key and may incur usage charges. No key or paid service is created automatically by this code.
- The current branch does not configure Cloudflare secrets and does not deploy to Production.
- Live Talk transcripts are currently stored in the visitor's browser chat history, not yet written into the business conversation tables in D1.
- Urdu pronunciation and recognition must be evaluated with real Pakistani Urdu and Urdu-English mixed speech before release. Do not mark Urdu voice as production-ready based only on a successful connection.
