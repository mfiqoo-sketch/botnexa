import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");

test("service worker refreshes the application shell from network on install", () => {
  assert.match(source, /const CACHE_NAME = "botnexa-shell-v25"/);
  assert.match(
    source,
    /cache\.addAll\(SHELL_URLS\.map\(url => new Request\(url, \{ cache: "reload" \}\)\)\)/
  );
  for (const asset of ["welcome.html", "workspace.html", "premium-ui.css?v=3", "reference-redesign.css?v=11", "piper-urdu.js", "remsy-avatar.svg"]) {
    assert.ok(source.includes('new URL("' + asset + '", APP_BASE)'), "missing shell asset: " + asset);
  }
});

test("service worker leaves API and cross-origin requests outside its cache", () => {
  assert.match(source, /url\.origin !== self\.location\.origin \|\| url\.pathname\.includes\("\/api\/"\)/);
});

test("service worker removes older BotNexa shell caches after activation", () => {
  assert.match(source, /key\.startsWith\("botnexa-shell-"\) && key !== CACHE_NAME/);
  assert.match(source, /self\.clients\.claim\(\)/);
});
