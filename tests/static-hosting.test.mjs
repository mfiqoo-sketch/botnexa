import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = path => fs.readFileSync(path, "utf8");

test("Worker static homepage opens the real BotNexa landing page on the same origin", () => {
  const html = read("public/index.html");
  assert.ok(html.includes('const destination = "./welcome.html" + window.location.search + window.location.hash;'));
  assert.match(html, /window\.location\.replace\(destination\);/);
  assert.ok(html.includes('href="https://mfiqoo-sketch.github.io/botnexa/"'));
  assert.doesNotMatch(html, /<meta http-equiv="refresh"/);
});

test("Worker static landing page uses same-origin API and admin routes", () => {
  const html = read("public/welcome.html");
  assert.ok(html.includes('const API_BASE="";'));
  assert.ok(html.includes('const API_URL=`${API_BASE}/api/chat`;'));
  assert.ok(html.includes('href="/admin"'));
  assert.doesNotMatch(html, /botnexa-api\.mfiqoo\.workers\.dev/);
});

test("Worker static workspace uses same-origin admin routes and local assets", () => {
  const html = read("public/workspace.html");
  assert.ok(html.includes('href="/admin"'));
  assert.ok(html.includes('href="/admin/customization"'));
  assert.doesNotMatch(html, /botnexa-api\.mfiqoo\.workers\.dev/);
  for (const asset of ["red-neon-workspace.css", "premium-ui.css", "icon.svg", "manifest.webmanifest"]) {
    assert.ok(fs.existsSync("public/" + asset), "Missing workspace asset: " + asset);
  }
});

test("All landing, workspace, PWA, and assistant assets are staged under the Worker assets directory", () => {
  for (const asset of [
    "_headers", "index.html", "welcome.html", "workspace.html", "privacy.html",
    "icon.svg", "manifest.webmanifest", "service-worker.js",
    "premium-ui.css", "reference-redesign.css", "red-neon-workspace.css",
    "piper-urdu.js", "remsy-avatar.svg"
  ]) {
    assert.ok(fs.existsSync("public/" + asset), "Missing Worker static asset: " + asset);
  }
  const landing = read("public/welcome.html");
  for (const asset of ["premium-ui.css", "reference-redesign.css", "piper-urdu.js", "remsy-avatar.svg"]) {
    assert.ok(landing.includes(asset), "Landing page no longer references " + asset);
  }
});

test("Wrangler serves static pages directly and runs only API/admin/account paths through the Worker first", () => {
  const config = JSON.parse(read("wrangler.jsonc"));
  assert.equal(config.assets?.directory, "./public");
  assert.equal(config.assets?.binding, "ASSETS");
  for (const route of ["/api/*", "/admin*", "/account/*"]) {
    assert.ok(config.assets?.run_worker_first?.includes(route), "Missing Worker-first route: " + route);
  }
  assert.equal(config.assets?.run_worker_first?.includes("/*"), false);
  assert.equal(config.assets?.run_worker_first?.includes("/"), false);
  const preview = read("wrangler.preview.jsonc");
  assert.ok(preview.includes('"directory": "./public"'));
  assert.ok(preview.includes('"binding": "ASSETS"'));
});

test("PWA shell cache includes the staged landing, workspace, and both stylesheet versions", () => {
  const worker = read("public/service-worker.js");
  assert.match(worker, /botnexa-shell-v24/);
  for (const path of [
    'new URL("welcome.html", APP_BASE).href',
    'new URL("workspace.html", APP_BASE).href',
    'new URL("privacy.html", APP_BASE).href',
    'new URL("premium-ui.css?v=16", APP_BASE).href',
    'new URL("red-neon-workspace.css?v=4", APP_BASE).href'
  ]) assert.ok(worker.includes(path), "PWA shell cache missing " + path);
});


test("Worker static assets receive baseline browser security headers", () => {
  const headers = read("public/_headers");
  for (const expected of [
    "X-Content-Type-Options: nosniff",
    "X-Frame-Options: DENY",
    "Referrer-Policy: no-referrer",
    "Permissions-Policy: camera=(), geolocation=(), microphone=(self)",
    "Cross-Origin-Resource-Policy: same-origin",
    "X-Robots-Tag: noindex"
  ]) assert.ok(headers.includes(expected), "Missing static security header: " + expected);
});
