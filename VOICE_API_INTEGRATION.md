# BotNexa Multilingual Voice API — Integration Contract

This document extends VOICE_CALL_UPGRADE.md for the current production architecture.

## Existing application endpoint
The website currently sends chat requests to:
- POST https://botnexa-api.mfiqoo.workers.dev/api/chat
The endpoint is a separate Cloudflare Worker service, not code hosted in this static GitHub Pages repository. Changes to index.html alone cannot add secure server-side speech recognition or TTS.

## Recommended API boundary
Add authenticated/rate-limited endpoints to the Worker (or a dedicated voice service behind it):

### POST /api/voice/transcribe
- Accept short audio chunks or a completed recording using multipart/form-data or a documented binary upload format.
- Enforce strict file size, duration, content-type, and request-rate limits.
- Use a multilingual speech recognition model with automatic language identification.
- Return JSON: { "text": "...", "language": "ur|en|...", "locale": "ur-PK|en-US|...", "is_final": true }.
- Preserve original language and script. No automatic translation or transliteration.
- Do not log or retain raw audio by default.

### POST /api/voice/speak
- Accept JSON: { "text": "...", "language": "ur|en|...", "locale": "ur-PK|en-US|..." }.
- Select a TTS voice explicitly capable of the requested language.
- Return audio bytes with an accurate Content-Type and no unrelated fallback voice.
- If Urdu TTS is not configured or unavailable, return a clear structured error (e.g. 503 with code VOICE_NOT_AVAILABLE); never return English audio as if it were Urdu.

### Live conversation
- Reuse the existing /api/chat conversation context and conversationId.
- Keep the microphone capture stream open between assistant turns where supported; pause capture while playing assistant audio to avoid echo, then resume without repeated browser SpeechRecognition restarts.
- Use Web Audio playback and avoid inserting synthetic notification sounds.
- Handle permission denial, network loss, silence, and TTS failures without ending the session unexpectedly.
- Provide a user-visible end-call control and clear microphone-active indicator.

## Secrets and deployment
- Provider API keys must remain Cloudflare Worker secrets. Never put keys in index.html, GitHub Pages assets, localStorage, or client-side JavaScript.
- Confirm the current Worker source repository, deployment workflow, and configured speech provider before implementation.
- Do not change the production Worker route or public API contract until regression tests pass.

## Frontend migration plan
1. Keep ordinary text chat unchanged.
2. Add a single shared voice client used by both the recording button and Live Talk.
3. For each captured chunk, call /api/voice/transcribe and use the returned language metadata.
4. Submit the transcript to /api/chat with conversation context and language metadata where supported.
5. Send REMSY's reply to /api/voice/speak using the reply's language; play returned audio.
6. Resume capture after playback; ensure no app-generated beep between turns.
7. Keep a clear fallback to text if microphone, network, or voice provider is unavailable.

## Required release tests
- English phrase is transcribed in Latin script and spoken in English.
- Urdu sentence is transcribed in Urdu script and spoken in Urdu.
- Switch between English and Urdu naturally during one call.
- No extra turn-transition beep.
- No microphone capture of REMSY's own playback (echo loop).
- Chat and business conversation history still work.
- API keys never appear in browser source or network responses.
