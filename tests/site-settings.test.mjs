import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const base = "https://botnexa-api.mfiqoo.workers.dev";

const guardedDb = {
  prepare() {
    throw new Error("Unauthenticated requests must not query D1.");
  }
};

async function request(path, method = "GET", headers = {}, body, env = {}) {
  return worker.fetch(new Request(base + path, {
    method,
    headers,
    body
  }), env);
}

test("global customization API requires the Super Admin session before D1 access", async () => {
  for (const [path, method, body] of [
    ["/admin/api/site-settings", "GET", undefined],
    ["/admin/api/site-settings", "PUT", JSON.stringify({ settings: {} })]
  ]) {
    const response = await request(path, method, {
      "Content-Type": "application/json"
    }, body, { BOTNEXA_DB: guardedDb });
    assert.equal(response.status, 401, method);
    assert.deepEqual(await response.json(), { error: "Unauthorized." }, method);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
});

test("global customization page sends unauthenticated visitors to admin login", async () => {
  const response = await request("/admin/customization", "GET", {}, undefined, {
    BOTNEXA_DB: guardedDb
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /BotNexa Admin/);
  assert.doesNotMatch(html, /Global Settings saved securely/);
});

test("global customization API rejects unsupported methods", async () => {
  const response = await request("/admin/api/site-settings", "POST");
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "Method not allowed." });
});

test("global customization page rejects non-GET methods", async () => {
  const response = await request("/admin/customization", "POST");
  assert.equal(response.status, 405);
});
