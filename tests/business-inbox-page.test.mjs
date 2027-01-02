import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const page = await readFile(new URL("../public/business-inbox.html", import.meta.url), "utf8");
const workspace = await readFile(new URL("../workspace.html", import.meta.url), "utf8");

test("business inbox is linked from workspace and uses tenant-scoped account APIs", () => {
  assert.ok(workspace.includes('href="./business-inbox.html"'), "workspace must expose the business inbox link");
  assert.match(page, /\/conversations/);
  assert.match(page, /\/messages/);
  assert.match(page, /\/control/);
  assert.match(page, /credentials:"same-origin"/);
  assert.ok(page.includes('fetch("./account/businesses"'));
  assert.match(page, /Business workspace/);
  assert.match(page, /cache:"no-store"/);
  assert.match(page, /Only a business owner or admin/);
});

test("business inbox exposes takeover and resume with optimistic control version", () => {
  assert.match(page, /action,expectedVersion:control\.version/);
  assert.match(page, /"takeover"/);
  assert.match(page, /"resume"/);
  assert.match(page, /Return to Remsy/);
  assert.match(page, /Only open conversations can change ownership/);
  assert.match(page, /finally\{controlBtn\.disabled=!\["owner","admin"\]\.includes\(role\)\|\|\$\("conversationState"\)\.textContent!=="open";\}/);
  assert.match(page, /Remsy's automated replies/);
});

test("business inbox does not pretend agent replies or assignment are available", () => {
  assert.match(page, /sending agent-authored replies and assigning individual agents are not available yet/i);
  assert.doesNotMatch(page, /localStorage|sessionStorage|indexedDB/i);
});

test("business inbox inline JavaScript has valid syntax", () => {
  const scripts = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  const result = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: scripts[0][1], encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr || "Inline JavaScript syntax check failed.");
});
