import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = path => fs.readFileSync(path, "utf8");

test("Legacy public homepage redirects to the current BotNexa app and preserves query and hash", () => {
  const html = read("public/index.html");
  assert.match(html, /<meta http-equiv="refresh" content="0;url=https:\/\/mfiqoo-sketch\.github\.io\/botnexa\/">/);
  assert.ok(html.includes('const target="https://mfiqoo-sketch.github.io/botnexa/"+window.location.search+window.location.hash;'));
  assert.match(html, /window\.location\.replace\(target\);/);
  assert.ok(html.includes('href="https://mfiqoo-sketch.github.io/botnexa/"'));
  assert.doesNotMatch(html, /url=\.\.\/|const target="\.\.\//);
  assert.doesNotMatch(html, /WORKER_ORIGIN|Sophia|Emmy|Rimsey|Remsi/);
});

test("Worker-hosted workspace uses same-origin account and business API paths", () => {
  const html = read("public/workspace.html");
  assert.match(html, /const PLATFORM_API_BASE=location\.hostname==="mfiqoo-sketch\.github\.io"\?"https:\/\/botnexa-api\.mfiqoo\.workers\.dev":"";/);
  assert.ok(html.includes("PLATFORM_API_BASE"));
});

test("Wrangler serves public files as Worker static assets and runs API routes through the Worker", () => {
  const config = JSON.parse(read("wrangler.jsonc"));
  assert.equal(config.assets?.directory, "./public");
  assert.equal(config.assets?.binding, "ASSETS");
  for (const route of ["/api/*", "/admin*", "/account/*"]) {
    assert.ok(config.assets?.run_worker_first?.includes(route), "Missing Worker-first route: " + route);
  }
  for (const path of ["public/index.html", "public/workspace.html", "public/icon.svg"]) {
    assert.ok(fs.existsSync(path), "Missing Worker static asset: " + path);
  }
});
