# BotNexa Free Multilingual AI and Voice — Preview Setup

This branch uses Cloudflare Workers AI for chat and speech recognition, plus the phone's built-in speech voice for audio replies.

## What changed
- Chat model: \`@cf/zai-org/glm-4.7-flash\`, a multilingual dialogue model.
- Speech recognition: \`@cf/openai/whisper\`, multilingual speech-to-text.
- Spoken replies: browser/device Speech Synthesis; no paid TTS API.
- Live Talk: continuous microphone capture with local silence detection and turn-by-turn transcription.
- Call duration: maximum 2 minutes.
- Sounds: one short connect tone and one different end tone; no tones between turns.
- OpenAI Realtime and OpenAI transcription endpoints have been removed from this branch.
- OpenRouter is no longer required by this branch.

## Cloudflare configuration
The Worker configuration declares an \`AI\` binding:

\`\`\`json
"ai": { "binding": "AI" }
\`\`\`

Cloudflare currently includes 10,000 Workers AI Neurons per day at no charge. To keep this strictly free, the Cloudflare account must remain on the Workers Free plan. On the Free plan, requests stop when the daily allocation or rate limit is reached. Do not upgrade, add paid credits, or enable a paid plan for this project.

If the account is already on a paid Workers plan, usage beyond the included allocation may be billed. Confirm the plan before deployment.

## Device voice limitations
The app selects a matching installed voice for the reply language. It cannot install missing voices. If Android has no Urdu voice installed, Urdu transcription and Urdu text replies can still work, but spoken Urdu may not be available until an Urdu TTS voice is installed.

## Preview checklist
1. Confirm the Cloudflare account is on Workers Free.
2. Confirm the AI binding is enabled in Preview.
3. Test Urdu, English, and mixed speech.
4. Check one other language if a matching device voice is installed.
5. Confirm the call stops at 02:00.
6. Confirm there is one tone on connection and one on hang-up only.
7. Confirm no turn-transition beeps and no microphone echo during Emmy's speech.
8. Confirm daily quota exhaustion stops requests and never falls back to a paid provider.

This remains a preview branch. Production \`main\` has not been changed or deployed.
