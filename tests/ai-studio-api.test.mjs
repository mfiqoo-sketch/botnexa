import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const base = "https://botnexa-api.mfiqoo.workers.dev";
const origin = base;

async function request(path, method = "GET", headers = {}, env = {}) {
  return worker.fetch(new Request(base + path, { method, headers }), { ACCOUNT_AUTH_ENABLED: "true", ...env });
}

test("AI Studio routes reject unsupported methods before authentication or D1 access", async () => {
  for (const method of ["PATCH"]) {
    const response = await request("/account/businesses/biz-1/ai-clones", method);
    assert.equal(response.status, 405);
    assert.deepEqual(await response.json(), { error: "Method not allowed." });
  }
});

test("AI Studio routes fail closed when the database binding is unavailable", async () => {
  const response = await request("/account/businesses/biz-1/ai-clones");
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("AI Studio list requires a verified account session and never queries D1 without one", async () => {
  const db = {
    prepare() { throw new Error("Unauthenticated request queried D1."); },
    batch() { throw new Error("Unauthenticated request queried D1."); }
  };
  const response = await request("/account/businesses/biz-1/ai-clones", "GET", {}, {
    BOTNEXA_DB: db
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
});

test("AI Studio create rejects cross-origin writes before reading the body", async () => {
  const db = {
    prepare() { throw new Error("Missing session must be denied."); },
    batch() { throw new Error("Missing session must be denied."); }
  };
  const response = await request("/account/businesses/biz-1/ai-clones", "POST", {
    Origin: "https://attacker.example",
    "Content-Type": "application/json"
  }, { BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
});

test("AI Studio item routes do not disclose whether a foreign clone exists", async () => {
  const db = {
    prepare() { throw new Error("Missing session must be denied."); },
    batch() { throw new Error("Missing session must be denied."); }
  };
  const response = await request("/account/businesses/biz-1/ai-clones/clone-secret", "GET", {}, {
    BOTNEXA_DB: db
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
});
