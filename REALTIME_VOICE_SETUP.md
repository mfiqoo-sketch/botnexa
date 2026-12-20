# BotNexa Free Multilingual AI and Voice — Preview Setup

This branch uses Cloudflare Workers AI for chat and speech recognition, plus the phone's built-in speech voice for audio replies.

## What changed
- Chat model: `@cf/zai-org/glm-4.7-flash`, a multilingual dialogue model.
- Speech recognition: `@cf/openai/whisper`, multilingual speech-to-text.
- Spoken replies: browser/device Speech Synthesis; no paid TTS API.
- Live Talk: continuous microphone capture with local silence detection and turn-by-turn transcription.
- Call duration: maximum 2 minutes.
- Sounds: one short connect tone and one different end tone; no tones between turns.
- OpenAI Realtime and OpenAI transcription endpoints have been removed from this branch.
- OpenRouter is no longer required by this branch.

## Cloudflare configuration
The Worker configuration declares an `AI` binding:

```json
"ai": { "binding": "AI" }
```

Cloudflare currently includes 10,000 Workers AI Neurons per day at no charge. To keep this strictly free, the Cloudflare account must remain on the Workers Free plan. On the Free plan, requests stop when the daily allocation or rate limit is reached. Do not upgrade, add paid credits, or enable a paid plan for this project.

If the account is already on a paid Workers plan, usage beyond the included allocation may be billed. Confirm the plan before deployment.

## Device voice limitations
The app selects a matching installed voice for the reply language. It cannot install missing voices. If Android has no Urdu voice installed, Urdu transcription and Urdu text replies can still work, but spoken Urdu may not be available until an Urdu TTS voice is installed.

## Automated verification
- GitHub Actions validation run #408 completed successfully for commit `c2e1c43adae556ff23821d4b5f8a5451ea25f260`.
- All 12 primary validation steps passed.
- Voice endpoint tests cover missing client IP, rate-limit denial, unsupported audio MIME type, cross-origin rejection before rate limiting/model use, missing Workers AI binding, non-multipart uploads, and successful forwarding of validated audio bytes to Whisper.
- These automated checks do not replace real Android microphone, Urdu recognition, TTS, and sound testing.

## Preview checklist
1. Confirm the Cloudflare account is on Workers Free.
2. Confirm the AI binding is enabled in Preview.
3. Test Urdu, English, and mixed speech.
4. Check one other language if a matching device voice is installed.
5. Confirm the call stops at 02:00.
6. Confirm there is one tone on connection and one on hang-up only.
7. Confirm no turn-transition beeps and no microphone echo during Emmy's speech.
8. Confirm daily quota exhaustion stops requests and never falls back to a paid provider.

This remains a preview branch. Production `main` has not been changed or deployed.

## Android Chrome test procedure

Run these checks only against a deployed preview of this branch, not production:

1. Open the preview in Android Chrome and allow microphone access when prompted.
2. Tap **LIVE TALK** once. Expected: the call starts, the timer begins at `02:00`, and only the single connection tone plays.
3. Say a short Urdu sentence, pause, and wait for Emmy's reply. Expected: the transcript stays in Urdu script where Whisper recognizes Urdu, and the call remains open.
4. Repeat in English, then switch between Urdu and English in the same call. Expected: each turn is transcribed independently and the reply language follows the text detected by the app.
5. While Emmy is speaking, stay quiet. Expected: the microphone does not capture Emmy's reply as a new user turn; there is no extra turn beep.
6. After Emmy finishes, speak again without tapping LIVE TALK. Expected: listening resumes automatically.
7. Test a quiet pause and a longer sentence. Expected: short pauses do not cut a sentence off; a completed turn is submitted once, not duplicated.
8. Tap **END TALK**. Expected: microphone access stops, the call closes, and only the single end tone plays.
9. Repeat and let the timer reach `00:00`. Expected: the call ends automatically at two minutes.
10. If the phone has no Urdu text-to-speech voice, record that separately: Urdu text recognition may work even when spoken Urdu output does not.

### Record each result

For each check, mark **Pass**, **Fail**, or **Not tested**, and note the Android version, Chrome version, device model, and whether an Urdu TTS voice is installed. Do not mark the voice feature as fully verified until these real-device checks are completed.

A failed or unavailable free AI request must show an understandable error and must not trigger a paid-provider fallback.
