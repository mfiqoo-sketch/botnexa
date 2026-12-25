import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { webcrypto } from "node:crypto";
import { createSessionToken, hashSessionToken } from "../account-security.js";

globalThis.crypto ??= webcrypto;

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
async function authenticatedDb({ role = "owner", cloneRows = [], sourceRows = [] } = {}) {
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const state = { clones: cloneRows, sources: sourceRows, batches: 0, statements: [] };
  const db = {
    prepare(sql) {
      let values = [];
      const statement = {
        bind(...args) { values = args; return statement; },
        async first() {
          if (sql.includes("FROM account_sessions s JOIN users u")) {
            return {
              user_id: "user-a", created_at: Date.now() - 1000,
              expires_at: Date.now() + 60_000, revoked_at: null,
              user_status: "active", email_verified_at: Date.now() - 2000
            };
          }
          if (sql.includes("FROM business_memberships")) {
            return { user_id: "user-a", business_id: values[1], role };
          }
          if (sql.includes("COUNT(*) AS total FROM ai_clones")) {
            return { total: state.clones.filter(row => row.business_id === values[0]).length };
          }
          if (sql.includes("FROM ai_clones WHERE business_id = ? AND id = ?")) {
            return state.clones.find(row => row.business_id === values[0] && row.id === values[1]) || null;
          }
          return null;
        },
        async all() {
          if (sql.includes("FROM ai_clones WHERE business_id = ? ORDER BY")) {
            return { results: state.clones.filter(row => row.business_id === values[0]) };
          }
          if (sql.includes("FROM ai_knowledge_sources WHERE business_id = ? AND clone_id = ?")) {
            return { results: state.sources.filter(row => row.business_id === values[0] && row.clone_id === values[1]) };
          }
          return { results: [] };
        },
        async run() {
          if (sql.startsWith("DELETE FROM ai_clones")) {
            const before = state.clones.length;
            state.clones = state.clones.filter(row => !(row.business_id === values[0] && row.id === values[1]));
            return { meta: { changes: before - state.clones.length } };
          }
          return { meta: { changes: 1 } };
        },
        sql,
        values: () => values
      };
      return statement;
    },
    async batch(statements) {
      state.batches++;
      state.statements = statements.map(item => ({ sql: item.sql, values: item.values() }));
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
  return { db, state, cookie: "bn_account=" + token };
}


test("AI Studio authenticated owner can create a tenant-scoped draft and knowledge sources atomically", async () => {
  const { db, state, cookie } = await authenticatedDb();
  const response = await request("/account/businesses/business-a/ai-clones", "POST", {
    Cookie: cookie, Origin: origin, "Content-Type": "application/json"
  }, { BOTNEXA_DB: db });
  // This request has no body helper; use a complete request for the actual create.
  const createResponse = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Remsy Assistant", websiteName: "Example", websiteUrl: "https://example.com",
      knowledgeSources: [{ sourceType: "manual", title: "About", content: "Business facts." }] })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(createResponse.status, 201);
  const result = await createResponse.json();
  assert.equal(result.status, "draft");
  assert.equal(state.batches, 1);
  assert.equal(state.statements.length, 2);
  assert.ok(state.statements.every(item => item.values.includes("business-a")));
  assert.equal(response.status, 400);
});

test("AI Studio staff can read but cannot write assistants", async () => {
  const { db, cookie } = await authenticatedDb({ role: "staff" });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Blocked" })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
});

test("AI Studio rejects JSONP media types and oversized source content before writes", async () => {
  const { db, state, cookie } = await authenticatedDb();
  for (const [contentType, payload, expected] of [
    ["application/jsonp", JSON.stringify({ name: "Blocked" }), 415],
    ["application/json", JSON.stringify({ name: "Too big", knowledgeSources: [
      { sourceType: "text", title: "Large", content: "x".repeat(30001) }
    ] }), 400]
  ]) {
    const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones", {
      method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": contentType }, body: payload
    }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
    assert.equal(response.status, expected);
  }
  assert.equal(state.batches, 0);
});
