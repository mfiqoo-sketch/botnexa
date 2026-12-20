# BotNexa Free Multilingual Voice — Preview Setup

This branch replaces the paid OpenAI Realtime path with a low-usage, no-voice-provider-key design.

## Voice architecture

- Speech recognition: Cloudflare Workers AI Whisper (\`@cf/openai/whisper\`) through the Worker-only \`AI\` binding.
- Live Talk: browser microphone capture with silence detection; each spoken turn is transcribed and sent to BotNexa chat.
- Voice replies: the device/browser's built-in Speech Synthesis engine. No paid TTS API is called.
- Call duration: hard maximum of 2 minutes per call.
- Sounds: one short tone when the call connects and one different tone when it ends. No turn-by-turn beeps.
- Language: Whisper is multilingual; the chat assistant is asked to reply in the customer's language. TTS selects a matching installed device voice when available.

## Cloudflare setup

The Worker configuration declares an \`AI\` binding for Workers AI. Cloudflare's Workers AI free allocation is 10,000 Neurons per day. On the Workers Free plan, requests stop when the daily allocation or rate limit is reached; they do not automatically switch to a paid voice provider.

**Important:** if the Cloudflare account is on a paid Workers plan, usage above the included free allocation may be billable. Confirm the account plan and AI usage before enabling. No \`OPENAI_API_KEY\` is required for voice.

## Device limits

- The browser can only speak languages for which the phone/browser has a suitable installed speech voice.
- If the phone has no Urdu voice, transcription can still work, but spoken Urdu replies may not be available until an Urdu voice is installed in Android Text-to-Speech settings.
- Real-world Urdu, English, and mixed-language testing is required before production release.

## Release safety

- This is a preview branch. Production \`main\` is unchanged.
- Do not merge or deploy until the preview is tested on Android Chrome.
