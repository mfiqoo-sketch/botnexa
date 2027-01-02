import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const page = await readFile(new URL("../public/account-ai-studio.html", import.meta.url), "utf8");

test("cloud AI Studio uses same-origin authenticated account APIs without browser token storage", () => {
  assert.match(page, /credentials:"same-origin"/);
  assert.match(page, /\/account\/login/);
  assert.match(page, /\/account\/me/);
  assert.match(page, /\/account\/businesses/);
  assert.doesNotMatch(page, /localStorage|sessionStorage|indexedDB/i);
  assert.match(page, /Cloud account access is currently disabled/);
});

test("cloud AI Studio exposes tenant-scoped assistant and version lifecycle actions", () => {
  assert.match(page, /\/ai-clones/);
  assert.match(page, /\/versions/);
  assert.match(page, /\/restore/);
  assert.match(page, /Immutable draft snapshot saved/);
  assert.match(page, /Nothing was published/);
  assert.match(page, /checkpoint/);
});

test("cloud AI Studio hides draft mutations from staff memberships", () => {
  assert.match(page, /\["owner","admin"\]\.includes\(state\.role\)/);
  assert.match(page, /el\.disabled=locked/);
  assert.match(page, /restore\.disabled=!canWrite\(\)/);
});

test("cloud AI Studio inline JavaScript has valid syntax", () => {
  const scripts = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  const result = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: scripts[0][1], encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr || "Inline JavaScript syntax check failed.");
});
