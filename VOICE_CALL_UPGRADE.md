# BotNexa Voice Call Upgrade

Status: implementation requirements captured; the current browser-only voice path is not sufficient for reliable automatic Urdu/English switching.

## User-observed problems
- English speech such as "How are you?" is being transcribed in Urdu script.
- Urdu speech is not consistently recognized in voice recording or Live Talk.
- REMSY's Urdu replies are not reliably spoken in Urdu; English speech is used instead.
- A repeated short tone/beep is heard between turns in Live Talk.
- The user expects the call to remain open for a natural two-way conversation.

## Current implementation findings
- `index.html` uses the browser Web Speech `SpeechRecognition` API and currently hard-codes `recognition.lang = "ur-PK"`. This explains why English speech can be rendered as Urdu-script text.
- Browser Web Speech recognition accepts one recognition language per session; changing a locale based only on the transcript is not genuine automatic language identification.
- Reply audio uses `window.speechSynthesis`. The code searches installed voices for Urdu, but a browser cannot synthesize natural Urdu reliably when the device has no Urdu TTS voice installed.
- Live Talk repeatedly restarts browser speech recognition. Some Android/browser speech services emit their own start/stop tones; page JavaScript cannot reliably mute system-level tones.
- A recent fix removed a silent speech-synthesis unlock utterance that could cause an Android beep. Keep that fix.

## Required implementation direction
1. Replace browser-only speech recognition for the production voice path with a server-backed multilingual speech-to-text service that detects the spoken language from audio. Do not force Urdu or English as a single fixed recognition locale.
2. Return both the transcript and detected language/locale. Preserve English in Latin script and Urdu in Urdu script. Do not translate or transliterate the user's words unless explicitly requested.
3. Use the detected language for the AI turn and for reply speech. Urdu replies must use a genuine Urdu-capable TTS voice; English replies must use an English voice.
4. Add explicit capability/error handling when Urdu STT or TTS is unavailable. Never silently route Urdu text through an unrelated English voice and claim Urdu audio is working.
5. Replace repeated browser recognition start/stop cycles with a streaming or chunked audio session where practical. Keep the call session open across user and assistant turns.
6. Remove app-generated notification/confirmation tones during the conversation. If a remaining tone is emitted by the operating system or browser speech service, eliminate that source by changing the audio capture path rather than pretending page code can mute it.
7. Persist the selected voice-call settings and conversation state safely; do not store raw microphone recordings unless the user explicitly opts in.

## Acceptance tests
- Speak "How are you?" in English: transcript is exactly English text, reply is English speech.
- Speak a natural Urdu sentence: transcript is Urdu script, reply is audible Urdu speech.
- Alternate English and Urdu in the same call without manually changing a language selector.
- No repeated turn-start/turn-end beep between normal conversational turns.
- The call remains active while REMSY speaks and automatically resumes listening after the reply.
- If network, microphone permission, or Urdu voice capability is unavailable, show a clear message and do not mislabel the output language.

## Regression protection
- Keep the existing fix that avoids queuing a silent `SpeechSynthesisUtterance(" ")` to unlock Android speech output.
- Keep the existing voice diagnostics and safe cleanup for interrupted speech runs.
- Verify both the recording button and Live Talk; they must share the same language-detection and speech-output pipeline.
