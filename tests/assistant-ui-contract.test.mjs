import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("welcome.html", "utf8");
const referenceCss = fs.readFileSync("reference-redesign.css", "utf8");
const worker = fs.readFileSync("worker.js", "utf8");
const voice = fs.readFileSync("piper-urdu.js", "utf8");
const avatar = fs.readFileSync("remsy-avatar.svg", "utf8");
const serviceWorker = fs.readFileSync("service-worker.js", "utf8");
const publicServiceWorker = fs.readFileSync("public/service-worker.js", "utf8");
const publicAvatar = fs.readFileSync("public/remsy-avatar.svg", "utf8");

test("Remsy identity is consistent across the customer-facing assistant UI", () => {
  assert.match(html, /Remsy AI/);
  assert.match(html, /Message Remsy|I’m Remsy/);
  assert.doesNotMatch(html, /REMSY AI|Message REMSY|I’m REMSY/);
  assert.match(html, /data-wordmark="Remsy"/);
  assert.match(worker, /Remsy uses the selected profile|Remsy defaults|instructions for Remsy/);
  assert.match(voice, /Remsy Urdu mein jawab de rahi hai/);
});

test("Remsy has a dedicated silver wordmark and headset avatar", () => {
  assert.match(html, /remsy-wordmark/);
  assert.doesNotMatch(html, /Modern AI Personality/);
  assert.match(html, /remsy-avatar\.svg/);
  assert.match(html, /data-wordmark="Remsy"/);
  assert.doesNotMatch(html, /(?:emmy|rimsey|sophia)-avatar[.]svg/i);
  assert.match(avatar, /aria-label="Remsy/);
  assert.match(avatar, /AI assistant portrait/);
  assert.match(avatar, /stroke-width="5\.2"/);
});

test("REMSY modal traps keyboard focus and closes with Escape", () => {
  assert.match(html, /if\(e\.key==="Escape"\)[\s\S]*?setOpen\(false\)/);
  assert.match(html, /if\(e\.key!=="Tab"\)return/);
  assert.match(html, /focusable\[0\].*focusable\[focusable\.length-1\]/);
});

test("closing or resetting the assistant aborts an in-flight chat request", () => {
  assert.match(html, /let activeChatRequestController=null/);
  assert.match(html, /pendingRequest\.abort\(\)/);
  assert.match(html, /setBusy\(false\);\s*chatHistory\.length=0/);
  assert.match(html, /signal:requestController\.signal/);
  assert.match(html, /activeChatRequestController===requestController/);
  assert.match(html, /clearTimeout\(requestTimeout\)/);
});

test("closing REMSY stops active voice input and ends Live Talk", () => {
  assert.match(html, /let stopVoiceInputGlobal=\(\)=>\{\}/);
  assert.match(html, /if\(liveTalkMode\)finishLiveTalk\(false\);\s*stopVoiceInputGlobal\(\)/);
  assert.match(html, /stopVoiceInputGlobal=stopVoiceInput/);
  assert.match(html, /directAssistantClose[\s\S]*?setOpen\(false\)/);
});

test("ordinary microphone input remains available while phone-call mode is hidden", () => {
  assert.match(html, /id="micBtn"/);
  assert.ok(html.includes("#liveTalkBtn,.live-call-screen{display:none!important}"));
  assert.doesNotMatch(html, /textContent="END TALK"/);
});


test("voice input detects Pakistani Urdu by default without a manual language selector", () => {
  assert.doesNotMatch(html, /id="voiceLanguage"|class="voice-language"/);
  assert.match(html, /recognition\.lang="ur-PK"/);
  assert.match(html, /recognition\.lang="en-US"/);
  assert.match(worker, /Detect the language of the latest user message/);
});

test("Remsy's server prompt defaults to Pakistani Urdu script and never forces Devanagari", () => {
  assert.match(worker, /Pakistani Urdu, use natural Pakistani Urdu written in the Urdu script by default/);
  assert.match(worker, /never switch it to Hindi or Devanagari/);
  assert.match(worker, /Roman Urdu only when requested or when the user writes in Roman Urdu/);
  assert.doesNotMatch(worker, /Never use Urdu\/Arabic script/);
});

test("global Remsy language settings offer Urdu script separately from Roman Urdu", () => {
  assert.match(worker, /"auto", "ur", "roman-ur", "en", "en-ur", "en-roman-ur"/);
  assert.match(worker, /<option value="ur">Urdu \(اردو\)<\/option>/);
  assert.match(worker, /<option value="roman-ur">Roman Urdu<\/option>/);
  assert.match(worker, /globalSettings\.aiLanguage === "ur"[\s\S]*?Pakistani Urdu using Urdu script/);
  assert.match(worker, /globalSettings\.aiLanguage === "en-ur"[\s\S]*?Pakistani Urdu script/);
  assert.match(worker, /Detect the customer's language[\s\S]*?use Urdu script by default/);
  assert.doesNotMatch(worker, /Detect whether the customer is using English or Pakistani Roman Urdu/);
});

test("voice recognition falls back to English when Urdu speech service is unavailable", () => {
  assert.match(html, /recognition\.lang==="ur-PK"[\s\S]*?recognition\.lang="en-US"/);
  assert.match(html, /if\(languageRestartPending\)/);
  assert.doesNotMatch(html, /languageRestartPending=true;manuallyStopped=true/);
});

test("voice recognition errors cancel pending language restarts", () => {
  assert.match(html, /const fail=\(message\)=>\{\s*manuallyStopped=true;languageRestartPending=false;if\(restartTimer\)clearTimeout\(restartTimer\);listening=false;recognitionStarting=false/);
});

test("manual microphone stop cancels a pending language-switch restart", () => {
  assert.match(html, /if\(listening\|\|recognitionStarting\)\{\s*manuallyStopped=true;languageRestartPending=false/);
  assert.match(html, /function stopVoiceInput\(\)\{manuallyStopped=true;languageRestartPending=false/);
});

test("typed chat language is auto-detected without a language selector", () => {
  assert.doesNotMatch(html, /languageMode:voiceLanguage\?\.value|id="voiceLanguage"/);
  assert.match(worker, /Detect the language of the latest user message/);
});

test("starting a new chat stops active voice input and speech playback", () => {
  assert.match(html, /if\(liveTalkMode\)finishLiveTalk\(false\);\s*stopVoiceInputGlobal\(\);\s*if\(activeSpeechRun\)\{activeSpeechRun\.cancel\(\);activeSpeechRun=null;\}/);
});

test("message audio can switch between replies and toggle the current reply off", () => {
  assert.match(html, /const sameButton=activeSpeechRun\.button===speak;activeSpeechRun\.cancel\(\);if\(sameButton\)return;\}playReplyAudio\(text,speak\)/);
  assert.match(html, /const run=\{button,cancel:/);
});

test("PWA shell caches the current REMSY assistant assets", () => {
  assert.match(serviceWorker, /botnexa-shell-v26/);
  assert.match(serviceWorker, /new URL\("remsy-avatar\.svg", APP_BASE\)/);
  assert.match(serviceWorker, /new URL\("welcome\.html", APP_BASE\)/);
  assert.match(serviceWorker, /new URL\("piper-urdu\.js", APP_BASE\)/);
  assert.doesNotMatch(serviceWorker, /(?:emmy|rimsey|sophia)-avatar[.]svg/i);
  assert.match(publicServiceWorker, /new URL\("remsy-avatar[.]svg", APP_BASE\)/);
  assert.doesNotMatch(publicServiceWorker, /(?:emmy|rimsey|sophia)-avatar[.]svg/i);
});

test("Urdu-script replies use the local Urdu voice engine", () => {
  assert.match(html, /const isUrdu=\/\[\\u0600-\\u06FF\]\/\.test\(value\)/);
  assert.match(html, /if\(isUrdu&&window\.BotNexaUrduVoice\)/);
  assert.doesNotMatch(html, /const isUrdu=\/\[\\\\u0600-\\\\u06FF\]/);
});

test("Roman Urdu speech does not get forced through an English voice", () => {
  assert.match(html, /const voice=preferredVoice\|\|\(romanUrdu\?null:voices\.find\(v=>\/\^en\(\[_-\]\|\$\)\/i\.test\(v\.lang\)\)\)/);
  assert.match(html, /utterance\.lang=voice\?\.lang\|\|\(romanUrdu\?"ur-PK":"en-US"\)/);
});

test("REMSY waits for the preferred Urdu voice when Android initially exposes only English voices", async () => {
  const source = html.match(/function waitForSpeechVoices\(synth,preferredLanguage=null,timeoutMs=1200\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(source, "voice wait helper must exist");
  const waitForVoices = new Function(source + "; return waitForSpeechVoices;")();
  let voices = [{ lang: "en-US" }];
  let changed = null;
  const synth = {
    getVoices: () => voices,
    addEventListener: (name, callback) => { if (name === "voiceschanged") changed = callback; },
    removeEventListener: (name, callback) => { if (name === "voiceschanged" && changed === callback) changed = null; }
  };
  const pending = waitForVoices(synth, "ur", 100);
  assert.equal(typeof changed, "function");
  voices = [{ lang: "en-US" }, { lang: "ur-PK" }];
  changed();
  const selected = await pending;
  assert.ok(selected.some(voice => voice.lang === "ur-PK"));
  assert.equal(changed, null);
});

test("Remsy chat exposes working New Chat and Export header controls", () => {
  assert.match(html, /id="newChat"/);
  assert.match(html, /id="downloadChat"/);
  assert.match(html, /newChatBtn\?\.addEventListener\("click"/);
  assert.match(html, /downloadChatBtn\?\.addEventListener\("click",downloadChat\)/);
  assert.match(html, /function downloadChat\(\)/);
  assert.match(html, /if\(downloadChatBtn\)downloadChatBtn\.disabled=chatHistory\.length===0/);
});

test("Remsy replies support copy and regenerate and in-flight requests can be stopped", () => {
  assert.match(html, /function addReplyActions\(el,text\)/);
  assert.match(html, /copy\.addEventListener\("click"/);
  assert.match(html, /regenerate\.addEventListener\("click"/);
  assert.match(html, /function regenerateLastResponse\(replyElement\)/);
  assert.match(html, /stopBtn\.addEventListener\("click"/);
  assert.match(html, /userStoppedRequest&&requestSessionVersion===chatSessionVersion/);
  assert.match(html, /sendBtn\.hidden=v;stopBtn\.hidden=!v/);
});

test("REMSY reply audio control remains visible while status clutter stays hidden", () => {
  assert.match(html, /\.message-speak\{display:inline-grid/);
  assert.doesNotMatch(html, /\.message-speak,\.call-status[^\{]*\{display:none!important\}/);
  assert.match(html, /speak\.addEventListener\("click"/);
});


test("standalone REMSY layout follows the live visual viewport when the mobile keyboard opens", () => {
  assert.match(html, /top:calc\(var\(--bn-visual-offset-top,0px\) \+ 11px\)!important/);
  assert.match(html, /height:calc\(var\(--bn-visual-height,100dvh\) - 22px\)!important/);
  assert.match(html, /top:calc\(var\(--bn-visual-offset-top,0px\) \+ 9px\)!important/);
  assert.match(html, /height:calc\(var\(--bn-visual-height,100dvh\) - 18px\)!important/);
  assert.match(html, /viewport\.addEventListener\("resize",update/);
});


test("microphone startup has a bounded watchdog and resets its timer on recognition events", () => {
  assert.match(html, /startWatchdog=setTimeout\(\(\)=>\{/);
  assert.match(html, /},8000\)/);
  assert.match(html, /recognition\.onstart=\(\)=>\{clearTimeout\(startWatchdog\)/);
  assert.match(html, /recognition\.onerror=e=>/);
  assert.match(html, /recognition\.onend=\(\)=>\{\s*clearTimeout\(startWatchdog\)/);
});

test("microphone transcripts never exceed the chat message character limit", () => {
  assert.match(html, /function appendVoiceTranscript\(value\)/);
  assert.match(html, /4000-current\.length-separator\.length/);
  assert.match(html, /appendVoiceTranscript\(recognizedText\)/);
});


test("bounded general-chat history always starts with a user message", () => {
  assert.match(html, /if\(selected\[0\]\?\.role===\"assistant\"\)selected\.shift\(\)/);
  assert.match(html, /const selected=\[\];let total=0/);
});

test("new chat starts immediately without a confirmation prompt", () => {
  assert.match(html, /newChatBtn\?\.addEventListener\("click",\(\)=>\{[\s\S]*?chatHistory\.length=0;conversationId=null/);
  assert.doesNotMatch(html, /confirm\("Start a new chat\?/);
});

test("Live Talk transcript heading is not styled as an error", () => {
  assert.match(html, /addMessage\("Live Talk transcript","bot"\)/);
  assert.doesNotMatch(html, /addMessage\("Live Talk transcript","bot","error"\)/);
});

test("failed chat requests remove the unsent bubble before restoring the draft", () => {
  assert.match(html, /const userMessageElement=liveTalkMode\?null:addMessage\(message,"user"\)/);
  assert.match(html, /if\(userMessageElement\?\.isConnected\)userMessageElement\.remove\(\);messageInput\.value=message/);
});

test("Send button is hidden only during Live Talk, never in ordinary embedded chat", () => {
  assert.match(html, /\.window\.live-call #sendBtn,\.window\.live-call \.composer-note,\.window\.live-call \.char-count\{display:none!important\}/);
  assert.doesNotMatch(html, /(?:^|[;{}])#sendBtn,\.window\.live-call/);
  assert.doesNotMatch(html, /\.window\.live-call \.window\.live-call #sendBtn/);
  assert.match(referenceCss, /\.window\.open #sendBtn\{[\s\S]*?pointer-events:auto/);
});

test("Android Send tap fallback submits through the native form without duplicate requests", () => {
  assert.match(html, /function installREMSYSendFallback\(\)/);
  assert.match(html, /document\.addEventListener\("pointerup",submitIfSendHit,\{capture:true,passive:false\}\)/);
  assert.match(html, /if\(now-lastSubmitAt<450\)return/);
  assert.match(html, /form\.requestSubmit\(\)/);
  assert.match(html, /sendBtn\.addEventListener\("pointerup",activateREMSYSend/);
  assert.match(html, /sendBtn\.addEventListener\("click",activateREMSYSend\)/);
  assert.match(html, /if\(sendBtn\.disabled\|\|activeChatRequestController\)return/);
  assert.match(referenceCss, /body\.assistant-direct \.window\.open #sendBtn\{[\s\S]*?z-index:122!important/);
});

test("closing embedded REMSY preserves the current page while standalone mode returns to workspace", () => {
  assert.match(html, /if\(directAssistantMode\)location\.replace\("\.\/workspace\.html"\)/);
  assert.match(html, /embedded popup, closing should only dismiss the chat/);
});


test("REMSY chat has no literal newline marker and uses the silver mobile palette", () => {
  assert.equal(html.includes("</style>\\n<link rel=\"stylesheet\" href=\"./premium-ui.css?v=2\">"), false);
  assert.match(html, /id="chatWindow"/);
  assert.match(referenceCss, /\.window\{border-color:#777;background:#0c0c0c/);
});

test("REMSY direct chat contains no visible escaped newline leakage or subtitle", () => {
  assert.equal(html.includes(String.raw`</style>\\n<link`), false);
  assert.equal(html.includes(String.raw`user-select:none}\\nbody.assistant-open`), false);
  assert.doesNotMatch(html, /Modern AI Personality/);
  assert.doesNotMatch(html, /id="voiceLanguage"/);
});

test("Roman Urdu replies prefer an Urdu speech voice when the device provides one", () => {
  assert.match(html, /function isRomanUrduSpeech\(value\)/);
  assert.match(html, /const romanUrdu=isRomanUrduSpeech\(value\)/);
  assert.match(html, /preferredVoice=romanUrdu\?voices\.find/);
  assert.match(html, /romanUrdu\?"ur-PK":"en-US"/);
});


test("REMSY translation preserves meaning, tone and technical details", () => {
  assert.match(worker, /TRANSLATION: When the user asks to translate/);
  assert.match(worker, /Preserve tone, names, numbers, units, technical terms, and formatting/);
});


test("REMSY streaming display normalizes partial text before it reaches the screen", () => {
  assert.match(html, /if\(textNode\)textNode\.textContent=normalizeAssistantText\(answer\)/);
});

test("REMSY normalizes escaped and slash-n line breaks before displaying replies", () => {
  assert.ok(html.includes("function normalizeAssistantText(value)"));
  assert.ok(html.includes("answer=normalizeAssistantText(answer)"));
  assert.ok(html.includes("answer=normalizeAssistantText(data.reply"));
});

test("REMSY assistant CSS contains no literal backslash-n sequences", () => {
  const style = html.slice(0, html.indexOf("</style>"));
  assert.equal(style.includes("\\n"), false);
});


test("REMSY normalization converts single-backslash escaped line breaks and slash-n markers", () => {
  const source = html.match(/function normalizeAssistantText\(value\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(source, "normalizer must exist");
  const normalize = new Function(source + "; return normalizeAssistantText;")();
  assert.equal(normalize("First\\nSecond"), "First\nSecond");
  assert.equal(normalize("First\\r\\nSecond"), "First\nSecond");
  assert.equal(normalize("First /nSecond"), "First\nSecond");
  assert.equal(normalize("First/nSecond"), "First\nSecond");
  assert.equal(normalize("First,/nSecond"), "First,\nSecond");
  assert.equal(normalize("First /n Second"), "First\n Second");
  assert.equal(normalize("First /nSecond"), "First\nSecond");
  assert.equal(normalize("Use the /node endpoint"), "Use the /node endpoint");
  assert.equal(normalize("Open /next for details"), "Open /next for details");
  assert.equal(normalize("Normal text"), "Normal text");
});
test("Roman Urdu detection avoids the common English word main and requires stronger Urdu cues", () => {
  const source = html.match(/function isRomanUrduSpeech\(value\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(source, "Roman Urdu detector must exist");
  const detect = new Function(source + "; return isRomanUrduSpeech;")();
  assert.equal(detect("The main feature is voice support."), false);
  assert.equal(detect("Main aap ki madad kar sakta hoon."), true);
  assert.equal(detect("Aap kya kar rahe hain?"), true);
  assert.equal(detect("This is a useful feature."), false);
  assert.match(html, /utterance\.rate=romanUrdu\?0\.92:1/);
});


test("assistant chat stream rejects malformed and unsupported event packets", () => {
  assert.match(html, /catch\(e\)\{throw new Error\("The assistant stream returned malformed data\. Please try again\."\);\}/);
  assert.match(html, /else throw new Error\("The assistant stream returned an unsupported event\."\);/);
});


test("Workspace and privacy pages use the exact Remsy assistant casing", () => {
  const workspace = fs.readFileSync("workspace.html", "utf8");
  const privacy = fs.readFileSync("privacy.html", "utf8");
  const publicWorkspace = fs.readFileSync("public/workspace.html", "utf8");
  const publicPrivacy = fs.readFileSync("public/privacy.html", "utf8");
  for (const page of [workspace, publicWorkspace]) {
    assert.match(page, /aria-label="Open Remsy AI assistant"><span>Remsy AI<\/span>/);
  }
  for (const page of [privacy, publicPrivacy]) {
    assert.match(page, /chat with Remsy,/);
  }
  for (const page of [workspace, privacy, publicWorkspace, publicPrivacy]) {
    assert.doesNotMatch(page, /REMSY AI|chat with REMSY/);
  }
});
