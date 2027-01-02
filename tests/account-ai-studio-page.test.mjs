import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const page = await readFile(new URL("../public/account-ai-studio.html", import.meta.url), "utf8");
const workspace = await readFile(new URL("../public/workspace.html", import.meta.url), "utf8");
const rootWorkspace = await readFile(new URL("../workspace.html", import.meta.url), "utf8");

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
  assert.ok(page.includes('restore.disabled=!canWrite()||selectedAssistant()?.status!=="draft"'));
});

test("cloud AI Studio inline JavaScript has valid syntax", () => {
  const scripts = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  const result = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: scripts[0][1], encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr || "Inline JavaScript syntax check failed.");
});

test("both workspace entry points expose the clearly gated cloud preview", () => {
  assert.match(workspace, /href="https:\/\/botnexa-api\.mfiqoo\.workers\.dev\/account-ai-studio\.html"/);
  assert.match(rootWorkspace, /href="https:\/\/botnexa-api\.mfiqoo\.workers\.dev\/account-ai-studio\.html"/);
  assert.match(workspace, /Account APIs remain behind the server release gate/);
});
test("restore UI reads the checkpoint version shape returned by the API", () => {
  assert.match(page, /result\.checkpointVersion\?\.versionNumber/);
});

test("account AI Studio preview is excluded from search indexing", () => {
  assert.match(page, /name="robots" content="noindex,nofollow"/);
});

test("workspace opens Cloud AI Studio on the Worker origin so account cookies remain same-origin", () => {
  const expected = 'https://botnexa-api.mfiqoo.workers.dev/account-ai-studio.html';
  assert.ok(workspace.includes(expected));
  assert.ok(rootWorkspace.includes(expected));
  assert.match(page, /credentials:"same-origin"/);
});

test("cloud AI Studio confirms server logout before clearing the signed-in workspace", () => {
  assert.ok(page.includes('await request("/account/logout"'));
  assert.ok(page.includes("Sign out could not be confirmed"));
  assert.ok(page.includes("finally{button.disabled=false;}"));
});

test("version restore is disabled for assistants that are not drafts", () => {
  assert.ok(page.includes('selectedAssistant()?.status!=="draft"'));
});

test("cloud AI Studio ignores stale business and assistant responses after selection changes", () => {
  assert.match(page, /businessLoadToken/);
  assert.match(page, /if\(loadToken!==state\.businessLoadToken\)return/);
  assert.match(page, /assistantLoadToken/);
  assert.match(page, /if\(loadToken!==state\.assistantLoadToken\|\|id!==state\.assistantId\)return/);
});

test("cloud AI Studio ignores stale version-history responses after switching businesses or assistants", () => {
  assert.match(page, /versionLoadToken/);
  assert.match(page, /const loadToken=\+\+state\.versionLoadToken,businessId=state\.businessId,assistantId=state\.assistantId/);
  assert.match(page, /if\(loadToken!==state\.versionLoadToken\|\|businessId!==state\.businessId\|\|assistantId!==state\.assistantId\)return/);
  assert.match(page, /state\.versionLoadToken\+\+/);
});
