import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("welcome.html", "utf8");
const worker = fs.readFileSync("worker.js", "utf8");

test("Rimsey identity is consistent in the assistant UI and model prompt", () => {
  assert.match(html, /Rimsey AI/);
  assert.match(html, /Message Rimsey/);
  assert.doesNotMatch(html, /Emmy/);
  assert.match(worker, /You are Rimsey, the multilingual customer-facing assistant/);
  assert.doesNotMatch(worker, /You are Emmy/);
});

test("closing or resetting the assistant aborts an in-flight chat request", () => {
  assert.match(html, /let activeChatRequestController=null/);
  assert.match(html, /pendingRequest\.abort\(\)/);
  assert.match(html, /setBusy\(false\);\s*chatHistory\.length=0/);
  assert.match(html, /signal:requestController\.signal/);
  assert.match(html, /activeChatRequestController===requestController/);
  assert.match(html, /clearTimeout\(requestTimeout\)/);
});

test("live-call mode stays hidden while ordinary microphone input remains available", () => {
  assert.match(html, /#liveTalkBtn,\.live-call-screen\{display:none!important\}/);
  assert.match(html, /id="micBtn"/);
});
