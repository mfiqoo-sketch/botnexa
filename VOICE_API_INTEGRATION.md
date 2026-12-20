# BotNexa Free Multilingual AI and Voice — Integration Contract

## Free model architecture
- Chat replies: Cloudflare Workers AI model \`@cf/zai-org/glm-4.7-flash\`, designed for multilingual dialogue across 100+ languages.
- Speech recognition: Cloudflare Workers AI Whisper \`@cf/openai/whisper\`, with multilingual transcription and language identification.
- Spoken replies: browser/device Speech Synthesis. No paid TTS provider is called.
- Live Talk: microphone capture stays open; local silence detection segments each spoken turn. Each turn is transcribed, sent through the same BotNexa chat endpoint, spoken by the device, then listening resumes.
- Call limit: 2 minutes maximum.
- Sound policy: one short tone when a call connects and a different short tone when it ends; no send/receive or turn-transition beeps.

## Endpoints
- \`POST /api/chat\`: uses the Workers AI binding for multilingual text responses and retains existing business profile and conversation handling.
- \`POST /api/voice/transcribe\`: accepts one short audio file using multipart/form-data and calls Cloudflare Whisper.
- There is no paid Realtime session endpoint and no OpenAI voice API key requirement.

## Limits and costs
Cloudflare documents a free Workers AI allocation of 10,000 Neurons per day. On the Workers Free plan, requests stop when the free allocation is exhausted or a rate limit is reached. Do not upgrade or add a paid billing method for this feature. If the account is on a paid Workers plan, usage above the included allocation may be billed; confirm the account plan before deployment.

## Language and device requirements
- Whisper handles multilingual speech recognition; the chat model supports 100+ languages.
- Speech output depends on the voices installed on the user's device/browser. The website selects a matching installed voice where available.
- The app cannot install missing voices. Urdu speech output requires an Urdu-capable Android/browser voice to be installed.
- Do not claim every language's spoken output is available unless a matching device voice is detected.

## Privacy and security
- Audio is sent to Cloudflare Workers AI for transcription and is not written to BotNexa's D1 database by this feature.
- Keep all model calls inside the Cloudflare Worker; never expose credentials in browser code.
- Preserve request origin checks, file-size validation, and per-IP rate limiting.

## Release checklist
1. Confirm the Cloudflare account remains on Workers Free and does not have a paid upgrade enabled.
2. Verify the AI binding is present in Preview and Production Worker configuration.
3. Test Urdu, English, and mixed Urdu-English on Android Chrome.
4. Test at least one additional language with an installed TTS voice.
5. Verify the two-minute timer and only connect/end tones.
6. Confirm speech playback is paused from microphone VAD to prevent echo.
7. Confirm daily quota exhaustion fails closed without paid-provider fallback.
8. Keep the production deployment unchanged until all tests pass.
