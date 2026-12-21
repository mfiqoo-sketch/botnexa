import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = path => fs.readFileSync(path, "utf8");

test("Worker-hosted homepage uses same-origin API while GitHub Pages keeps its Worker API fallback", () => {
  const html = read("public/index.html");
  assert.match(html, /const WORKER_ORIGIN="https:\/\/botnexa-api\.mfiqoo\.workers\.dev";/);
  assert.match(html, /const API_BASE=location\.hostname==="botnexa-api\.mfiqoo\.workers\.dev"\?"":WORKER_ORIGIN;/);
  assert.ok(html.includes("const API_URL=") && html.includes("/api/chat"));
  assert.ok(html.includes('chatForm?.addEventListener("submit",event=>event.preventDefault(),{capture:true})'));
  assert.ok(html.includes("const API_URL=") && html.includes("/api/chat"));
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
