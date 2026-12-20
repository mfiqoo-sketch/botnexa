# BotNexa Multilingual Voice Upgrade

## User-observed issues
- English speech was transcribed in Urdu script.
- Urdu recognition and Urdu spoken replies were unreliable.
- A repeated short beep occurred between turns.
- The user wants a call-style session that remains open between turns.

## New implementation direction
- Remove fixed browser SpeechRecognition locale settings.
- Use Cloudflare Workers AI Whisper for multilingual speech-to-text.
- Use Cloudflare Workers AI multilingual chat model \`@cf/zai-org/glm-4.7-flash\` for replies.
- Use the device's installed Speech Synthesis voice for spoken replies, selecting by detected script/language.
- Keep microphone capture open during Live Talk and segment speech locally using silence detection; pause detection while Emmy speaks.
- Limit each call to two minutes.
- Play only one connect tone and one end tone. Do not play tones between user/assistant turns.
- Do not use OpenAI Realtime, paid TTS, or OpenAI transcription APIs.

## Known limitations
- The Cloudflare free allocation is 10,000 Neurons per day. On the Workers Free plan, excess requests stop rather than automatically upgrading.
- On a paid Workers plan, usage beyond the free allocation may be billable. The account must stay on the Free plan for a strict zero-cost setup.
- Browser/device TTS can only speak languages with installed voices. Urdu output depends on an Urdu-capable device voice.
- Live Talk uses short speech chunks rather than a fully streamed duplex audio model, so there may be a short pause while each turn is transcribed and answered.

## Acceptance tests
- English spoken phrase remains in Latin script and receives an English response.
- Pakistani Urdu speech remains in Urdu script and receives a Pakistani Urdu response.
- User can switch languages in one call.
- No extra beep between turns.
- Exactly one call-start tone and one call-end tone.
- Microphone capture does not record Emmy's own reply.
- Call ends automatically at two minutes.
- If the free quota is exhausted, the request fails with a clear message and no paid fallback.
