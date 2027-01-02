import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const page = await readFile(new URL("../public/business-export.html", import.meta.url), "utf8");
const workspace = await readFile(new URL("../workspace.html", import.meta.url), "utf8");

test("business export page is linked from the workspace and uses the owner-only API", () => {
  assert.match(workspace, /href="\.\/business-export\.html"/);
  assert.match(page, /\/export-events/);
  assert.match(page, /\/export/);
  assert.match(page, /credentials:"same-origin"/);
  assert.match(page, /cache:"no-store"/);
  assert.match(page, /business ID/i);
  assert.match(page, /owner/);
});

test("business export page assembles every bounded page before downloading JSON", () => {
  assert.match(page, /offset\+=500/);
  assert.match(page, /part\.hasMore/);
  assert.match(page, /collectionDone\.size===collectionNames\.size/);
  assert.match(page, /new Blob\(\[JSON\.stringify\(combined,null,2\)\]/);
  assert.match(page, /2001/);
  assert.match(page, /1000000/);
});

test("business export page avoids persisting business identifiers or export data in browser storage", () => {
  assert.doesNotMatch(page, /localStorage|sessionStorage|indexedDB/i);
  assert.match(page, /does not store it/i);
  assert.match(page, /customer contact details/i);
  assert.match(page, /credentials, session tokens, secrets/i);
});

test("business export inline JavaScript has valid syntax", () => {
  const scripts = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  const result = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: scripts[0][1], encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr || "Inline JavaScript syntax check failed.");
});
