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
async function authenticatedDb({ role = "owner", businessStatus = "active", cloneRows = [], sourceRows = [], versionRows = [], failBatch = false, failReads = false, failRun = false } = {}) {
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const state = { clones: cloneRows, sources: sourceRows, versions: versionRows, batches: 0, statements: [], runs: [] };
  const db = {
    prepare(sql) {
      let values = [];
      const statement = {
        bind(...args) { values = args; return statement; },
        async first() {
          if (failReads && (sql.includes("FROM ai_clones") || sql.includes("FROM ai_knowledge_sources") || sql.includes("FROM ai_clone_versions"))) {
            throw new Error("simulated D1 read failure");
          }
          if (sql.includes("FROM account_sessions s JOIN users u")) {
            assert.equal(values[0], tokenHash, "session lookup must use only the token digest");
            return {
              user_id: "user-a", created_at: Date.now() - 1000,
              expires_at: Date.now() + 60_000, revoked_at: null,
              user_status: "active", email_verified_at: Date.now() - 2000
            };
          }
          if (sql.includes("FROM business_memberships")) {
            return { user_id: "user-a", business_id: values[1], role };
          }
          if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) {
            return businessStatus === "active" ? { id: values[0] } : null;
          }
          if (sql.includes("COUNT(*) AS total FROM ai_clones")) {
            return { total: state.clones.filter(row => row.business_id === values[0]).length };
          }
          if (sql.includes("FROM ai_clones WHERE business_id = ? AND id = ?")) {
            const row = state.clones.find(item => item.business_id === values[0] && item.id === values[1]);
            return row ? { ...row, updatedAt: row.updatedAt ?? row.updated_at } : null;
          }
          if (sql.includes("FROM ai_clone_versions WHERE business_id = ? AND clone_id = ? LIMIT 1")) {
            return state.versions.find(row => row.business_id === values[0] && row.clone_id === values[1]) || null;
          }
          if (sql.includes("FROM ai_clone_versions WHERE business_id = ? AND clone_id = ? AND id = ?")) {
            const row = state.versions.find(item => item.business_id === values[0] &&
              item.clone_id === values[1] && item.id === values[2]);
            return row ? { ...row, snapshotJson: row.snapshotJson ?? row.snapshot_json } : null;
          }
          if (sql.includes("COALESCE(MAX(version_number), 0)")) {
            const versions = state.versions.filter(row => row.business_id === values[0] && row.clone_id === values[1]);
            return { latestVersion: versions.reduce((max, row) => Math.max(max, row.version_number), 0) };
          }
          return null;
        },
        async all() {
          if (failReads && (sql.includes("FROM ai_clones") || sql.includes("FROM ai_knowledge_sources"))) {
            throw new Error("simulated D1 read failure");
          }
          if (sql.includes("FROM ai_clones WHERE business_id = ? ORDER BY")) {
            return { results: state.clones.filter(row => row.business_id === values[0]) };
          }
          if (sql.includes("FROM ai_knowledge_sources WHERE business_id = ? AND clone_id = ?")) {
            return { results: state.sources.filter(row => row.business_id === values[0] && row.clone_id === values[1])
              .map(row => ({ ...row, sourceType: row.sourceType ?? row.source_type })) };
          }
          if (sql.includes("FROM ai_clone_versions WHERE business_id = ? AND clone_id = ?")) {
            return { results: state.versions.filter(row => row.business_id === values[0] && row.clone_id === values[1])
              .sort((a, b) => b.version_number - a.version_number).slice(0, 100) };
          }
          return { results: [] };
        },
        async run() {
          state.runs.push({ sql, values });
          if (failRun) throw new Error("simulated D1 run failure");
          if (sql.startsWith("DELETE FROM ai_clones")) {
            const before = state.clones.length;
            state.clones = state.clones.filter(row => !(row.business_id === values[0] && row.id === values[1]));
            return { meta: { changes: before - state.clones.length } };
          }
          if (sql.startsWith("INSERT INTO ai_clone_versions")) {
            const duplicate = state.versions.some(row => row.business_id === values[1] &&
              row.clone_id === values[2] && row.version_number === values[3]);
            if (duplicate) return { meta: { changes: 0 } };
            state.versions.push({ id: values[0], business_id: values[1], clone_id: values[2],
              version_number: values[3], snapshot_json: values[4], created_by_user_id: values[5], created_at: values[6] });
            return { meta: { changes: 1 } };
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
      if (failBatch) throw new Error("simulated D1 batch failure");
      state.statements = statements.map(item => ({ sql: item.sql, values: item.values() }));
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
  return { db, state, cookie: "bn_account=" + token };
}


test("AI Studio authenticated owner can create a tenant-scoped draft and knowledge sources atomically", async () => {
  const { db, state, cookie } = await authenticatedDb();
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
});

test("AI Studio denies members of inactive businesses before reading or writing assistants", async () => {
  for (const method of ["GET", "POST", "PUT", "DELETE"]) {
    const { db, state, cookie } = await authenticatedDb({
      businessStatus: "inactive",
      cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Existing" }]
    });
    const itemPath = method === "GET" || method === "POST"
      ? "/account/businesses/business-a/ai-clones"
      : "/account/businesses/business-a/ai-clones/clone-a";
    const response = await worker.fetch(new Request(base + itemPath, {
      method,
      headers: {
        Cookie: cookie,
        ...(method !== "GET" ? { Origin: origin, "Content-Type": "application/json" } : {})
      },
      ...(method === "POST" || method === "PUT" ? {
        body: JSON.stringify({ name: "Blocked", knowledgeSources: [] })
      } : {})
    }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
    assert.equal(response.status, 404, method);
    assert.deepEqual(await response.json(), { error: "Business not found or inactive." });
    assert.equal(state.batches, 0);
    assert.equal(state.runs.length, 0);
  }
});

test("AI Studio create enforces the assistant cap in the atomic insert under concurrent requests", async () => {
  const { db, state, cookie } = await authenticatedDb();
  let batchStatements = [];
  db.batch = async statements => {
    batchStatements = statements.map(item => ({ sql: item.sql, values: item.values() }));
    return statements.map((_, index) => ({ meta: { changes: index === 0 ? 0 : 0 } }));
  };
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Concurrent Remsy", knowledgeSources: [
      { sourceType: "manual", title: "About", content: "Business facts." }
    ] })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    error: "The business is unavailable or has reached the 30-assistant limit."
  });
  assert.equal(batchStatements.length, 2);
  assert.match(batchStatements[0].sql, /SELECT COUNT\(\*\) FROM ai_clones WHERE business_id = \?/);
  assert.ok(batchStatements[0].sql.includes(" < ?"));
  assert.match(batchStatements[1].sql, /WHERE EXISTS \(SELECT 1 FROM ai_clones WHERE id = \? AND business_id = \?\)/);
  assert.equal(state.batches, 0);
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


test("AI Studio owner updates only the clone and knowledge sources inside the selected business", async () => {
  const clone = { id: "clone-a", business_id: "business-a", name: "Before", status: "draft" };
  const { db, state, cookie } = await authenticatedDb({ cloneRows: [clone] });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a", {
    method: "PUT", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Updated Remsy", websiteName: "Example", websiteUrl: "https://example.com",
      knowledgeSources: [{ sourceType: "manual", title: "Hours", content: "Open weekdays." }] })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.equal(state.batches, 1);
  assert.equal(state.statements[0].sql.includes("WHERE business_id = ? AND id = ?"), true);
  assert.deepEqual(state.statements[0].values.slice(-2), ["business-a", "clone-a"]);
  assert.equal(state.statements[1].sql.includes("WHERE business_id = ? AND clone_id = ?"), true);
  assert.deepEqual(state.statements[1].values, ["business-a", "clone-a"]);
  assert.ok(state.statements.every(item => !item.sql.includes("WHERE id = ?")));
});

test("AI Studio staff cannot update a clone", async () => {
  const { db, state, cookie } = await authenticatedDb({ role: "staff" });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a", {
    method: "PUT", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Blocked", websiteName: "", websiteUrl: "", knowledgeSources: [] })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.equal(state.batches, 0);
});

test("AI Studio delete is tenant-scoped and returns not found for a clone outside that tenant", async () => {
  const foreignClone = { id: "clone-secret", business_id: "business-b", name: "Private", status: "draft" };
  const { db, state, cookie } = await authenticatedDb({ cloneRows: [foreignClone] });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-secret", {
    method: "DELETE", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Assistant not found." });
  assert.equal(state.clones.length, 1);
  assert.equal(state.runs.length, 0, "foreign clone must be rejected before any delete attempt");
});

test("AI Studio successful delete binds both business and clone identifiers", async () => {
  const clone = { id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" };
  const { db, state, cookie } = await authenticatedDb({ cloneRows: [clone] });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a", {
    method: "DELETE", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.equal(state.clones.length, 0);
  assert.equal(state.runs[0].sql, "DELETE FROM ai_clones WHERE business_id = ? AND id = ? AND status = 'draft'");
  assert.deepEqual(state.runs[0].values, ["business-a", "clone-a"]);
});


test("AI Studio create returns service unavailable when the atomic D1 batch fails", async () => {
  const { db, state, cookie } = await authenticatedDb({ failBatch: true });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Remsy Assistant", knowledgeSources: [
      { sourceType: "manual", title: "About", content: "Business facts." }
    ] })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "AI Studio cloud service is temporarily unavailable."
  });
  assert.equal(state.batches, 1);
  assert.equal(state.clones.length, 0);
});


test("AI Studio list returns only assistants belonging to the authenticated business", async () => {
  const rows = [
    { id: "clone-a", business_id: "business-a", name: "Tenant A" },
    { id: "clone-b", business_id: "business-b", name: "Tenant B" }
  ];
  const { db, cookie } = await authenticatedDb({ cloneRows: rows });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones", {
    headers: { Cookie: cookie }
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { assistants: [rows[0]] });
});

test("AI Studio item GET scopes both assistant and knowledge sources to the business", async () => {
  const clone = { id: "clone-a", business_id: "business-a", name: "Tenant A" };
  const sources = [
    { id: "source-a", business_id: "business-a", clone_id: "clone-a", content: "Allowed" },
    { id: "source-b", business_id: "business-b", clone_id: "clone-a", content: "Private" }
  ];
  const { db, cookie } = await authenticatedDb({ cloneRows: [clone], sourceRows: sources });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a", {
    headers: { Cookie: cookie }
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.assistant.id, "clone-a");
  assert.deepEqual(result.knowledgeSources, [sources[0]]);
});

test("AI Studio list and item GET return controlled 503 responses on D1 read failures", async () => {
  for (const path of [
    "/account/businesses/business-a/ai-clones",
    "/account/businesses/business-a/ai-clones/clone-a"
  ]) {
    const { db, cookie } = await authenticatedDb({ failReads: true });
    const response = await worker.fetch(new Request(base + path, { headers: { Cookie: cookie } }), {
      ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: "AI Studio cloud service is temporarily unavailable."
    });
  }
});

test("AI Studio update returns controlled 503 when the atomic D1 batch fails", async () => {
  const { db, state, cookie } = await authenticatedDb({ failBatch: true,
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }] });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a", {
    method: "PUT", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Updated", knowledgeSources: [] })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "AI Studio cloud service is temporarily unavailable."
  });
  assert.equal(state.batches, 1);
});

test("AI Studio update returns not found when its tenant-scoped update changes no row", async () => {
  const { db, cookie } = await authenticatedDb();
  db.batch = async () => [{ meta: { changes: 0 } }];
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/missing", {
    method: "PUT", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Missing", knowledgeSources: [] })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Assistant not found." });
});

test("AI Studio delete returns controlled 503 when D1 delete fails", async () => {
  const { db, cookie } = await authenticatedDb({
    failRun: true,
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }]
  });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a", {
    method: "DELETE", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "AI Studio cloud service is temporarily unavailable."
  });
});


test("AI Studio stops reading a streamed body as soon as it exceeds the byte limit", async () => {
  const { db, state, cookie } = await authenticatedDb();
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024));
      controller.enqueue(new Uint8Array(1));
    },
    cancel() { cancelled = true; }
  });
  const request = new Request(base + "/account/businesses/business-a/ai-clones", {
    method: "POST",
    headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body,
    duplex: "half"
  });
  const response = await worker.fetch(request, { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
  assert.equal(state.batches, 0);
});


test("AI Studio update enforces the streamed body limit before D1 writes", async () => {
  const { db, state, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Before", status: "draft" }]
  });
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024));
      controller.enqueue(new Uint8Array(1));
    }
  });
  const request = new Request(base + "/account/businesses/business-a/ai-clones/clone-a", {
    method: "PUT",
    headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body,
    duplex: "half"
  });
  const response = await worker.fetch(request, { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: "AI assistant data is too large." });
  assert.equal(state.batches, 0);
});


test("AI Studio refuses to edit or delete active and archived assistants", async () => {
  for (const status of ["active", "archived"]) {
    for (const method of ["PUT", "DELETE"]) {
      const { db, state, cookie } = await authenticatedDb({
        cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Protected", status }]
      });
      const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a", {
        method,
        headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
        ...(method === "PUT" ? { body: JSON.stringify({ name: "Changed", knowledgeSources: [] }) } : {})
      }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
      assert.equal(response.status, 409, status + " " + method);
      assert.match((await response.json()).error, /Only draft assistants can be/);
      assert.equal(state.batches, 0);
      assert.equal(state.runs.length, 0);
      assert.equal(state.clones[0].status, status);
    }
  }
});


test("AI Studio pre-publish validation reports structural readiness without publishing", async () => {
  const { db, state, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }],
    sourceRows: [{ id: "source-a", business_id: "business-a", clone_id: "clone-a",
      source_type: "manual", title: "About", content: "Verified business information." }]
  });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/validate", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.valid, true);
  assert.equal(result.status, "ready_for_review");
  assert.equal(result.publishable, false);
  assert.equal(result.evaluation, "structural_only");
  assert.equal(result.populatedSourceCount, 1);
  assert.ok(result.checks.every(check => check.passed));
  assert.equal(state.batches, 0);
  assert.equal(state.runs.length, 0);
});

test("AI Studio pre-publish validation reports missing knowledge and never marks the draft publishable", async () => {
  const { db, state, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }],
    sourceRows: [{ id: "source-a", business_id: "business-a", clone_id: "clone-a",
      source_type: "manual", title: "Empty", content: "   " }]
  });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/validate", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.valid, false);
  assert.equal(result.status, "needs_work");
  assert.equal(result.publishable, false);
  assert.equal(result.checks.find(check => check.id === "knowledge_source").passed, false);
  assert.equal(state.batches, 0);
  assert.equal(state.runs.length, 0);
});

test("AI Studio pre-publish validation is tenant-scoped and rejects non-draft assistants", async () => {
  for (const status of ["active", "archived"]) {
    const { db, state, cookie } = await authenticatedDb({
      cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Protected", status }]
    });
    const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/validate", {
      method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
    }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
    assert.equal(response.status, 409);
    assert.equal(state.batches, 0);
    assert.equal(state.runs.length, 0);
  }
  const { db, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-secret", business_id: "business-b", name: "Private", status: "draft" }]
  });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-secret/validate", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 404);
});

test("AI Studio pre-publish validation rejects cross-origin requests before assistant reads", async () => {
  const { db, cookie } = await authenticatedDb();
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/validate", {
    method: "POST", headers: { Cookie: cookie, Origin: "https://attacker.example", "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
});


test("AI Studio pre-publish validation detects knowledge source counts above the configured cap", async () => {
  const sourceRows = Array.from({ length: 21 }, (_, index) => ({
    id: "source-" + index, business_id: "business-a", clone_id: "clone-a",
    source_type: "manual", title: "Source " + index, content: "Business fact " + index
  }));
  const { db, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }],
    sourceRows
  });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/validate", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.valid, false);
  assert.equal(result.sourceCount, 21);
  assert.equal(result.checks.find(check => check.id === "source_limit").passed, false);
});

test("AI Studio owner creates an immutable tenant-scoped snapshot without publishing the draft", async () => {
  const { db, state, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", website_name: "Shop",
      website_url: "https://shop.example", status: "draft" }],
    sourceRows: [{ id: "source-a", business_id: "business-a", clone_id: "clone-a",
      source_type: "manual", title: "Hours", content: "Open weekdays." }]
  });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.version.versionNumber, 1);
  assert.match(result.notice, /not published/);
  assert.equal(state.versions.length, 1);
  const snapshot = JSON.parse(state.versions[0].snapshot_json);
  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.assistant.name, "Remsy");
  assert.equal(snapshot.knowledgeSources[0].content, "Open weekdays.");
  assert.equal(snapshot.knowledgeSources[0].sourceType, "manual");
  assert.equal(state.clones[0].status, "draft");
  assert.equal(state.batches, 0);
  assert.equal(state.runs.length, 1);
  assert.match(state.runs[0].sql, /NOT EXISTS/);
  assert.ok(state.runs[0].sql.includes("business_id = ?"));
});

test("AI Studio version history is read-only and tenant-scoped for staff", async () => {
  const { db, cookie } = await authenticatedDb({
    role: "staff",
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }],
    versionRows: [
      { id: "version-a", business_id: "business-a", clone_id: "clone-a", version_number: 1, created_at: 10 },
      { id: "version-secret", business_id: "business-b", clone_id: "clone-a", version_number: 99, created_at: 20 }
    ]
  });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions", {
    method: "GET", headers: { Cookie: cookie }
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.versions.length, 1);
  assert.equal(result.versions[0].id, "version-a");
});

test("AI Studio staff cannot create version snapshots and active assistants cannot be snapshotted", async () => {
  const staff = await authenticatedDb({ role: "staff",
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }] });
  const denied = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions", {
    method: "POST", headers: { Cookie: staff.cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: staff.db });
  assert.equal(denied.status, 403);
  assert.equal(staff.state.runs.length, 0);

  const active = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Published", status: "active" }]
  });
  const rejected = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions", {
    method: "POST", headers: { Cookie: active.cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: active.db });
  assert.equal(rejected.status, 409);
  assert.equal(active.state.runs.length, 0);
});

test("AI Studio version creation rejects cross-origin and malformed requests", async () => {
  const { db, state, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }]
  });
  const foreign = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions", {
    method: "POST", headers: { Cookie: cookie, Origin: "https://attacker.example", "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(foreign.status, 403);
  const malformed = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ version: 9 })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(malformed.status, 400);
  assert.equal(state.runs.length, 0);
});

test("AI Studio version API fails closed on unavailable history reads", async () => {
  const { db, cookie } = await authenticatedDb({ failReads: true });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions", {
    method: "GET", headers: { Cookie: cookie }
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 503);
});

test("AI Studio owner restores a saved snapshot to a draft and checkpoints the previous draft atomically", async () => {
  const snapshot = {
    schemaVersion: 1,
    assistant: { name: "Earlier Remsy", websiteName: "Old site", websiteUrl: "https://old.example" },
    knowledgeSources: [{ sourceType: "manual", title: "Hours", content: "Open Monday to Friday." }]
  };
  const { db, state, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Current Remsy",
      website_name: "Current site", website_url: "https://current.example", status: "draft", updated_at: 10 }],
    sourceRows: [{ id: "current-source", business_id: "business-a", clone_id: "clone-a",
      source_type: "text", title: "Current", content: "Current draft content." }],
    versionRows: [{ id: "version-old", business_id: "business-a", clone_id: "clone-a",
      version_number: 1, snapshot_json: JSON.stringify(snapshot), created_at: 5 }]
  });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions/version-old/restore", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.status, "draft");
  assert.equal(result.restoredFromVersionId, "version-old");
  assert.equal(result.checkpointVersion.versionNumber, 2);
  assert.match(result.notice, /nothing was published/);
  assert.equal(state.batches, 1);
  assert.equal(state.statements.length, 4);
  assert.match(state.statements[0].sql, /INSERT INTO ai_clone_versions/);
  assert.match(state.statements[1].sql, /updated_at = \?/);
  assert.match(state.statements[1].sql, /status = 'draft'/);
  assert.match(state.statements[2].sql, /DELETE FROM ai_knowledge_sources/);
  assert.match(state.statements[3].sql, /INSERT INTO ai_knowledge_sources/);
  assert.ok(state.statements.every(statement => statement.sql.includes("business_id")));
});

test("AI Studio version restore rejects staff, active assistants and versions from another tenant", async () => {
  const saved = { id: "version-a", business_id: "business-a", clone_id: "clone-a",
    version_number: 1, snapshot_json: JSON.stringify({ schemaVersion: 1,
      assistant: { name: "Remsy" }, knowledgeSources: [] }) };
  const staff = await authenticatedDb({ role: "staff",
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }],
    versionRows: [saved] });
  const staffResponse = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions/version-a/restore", {
    method: "POST", headers: { Cookie: staff.cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: staff.db });
  assert.equal(staffResponse.status, 403);
  assert.equal(staff.state.batches, 0);

  const active = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Active", status: "active" }],
    versionRows: [saved] });
  const activeResponse = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions/version-a/restore", {
    method: "POST", headers: { Cookie: active.cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: active.db });
  assert.equal(activeResponse.status, 409);
  assert.equal(active.state.batches, 0);

  const foreign = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Draft", status: "draft" }],
    versionRows: [{ ...saved, business_id: "business-b" }] });
  const foreignResponse = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions/version-a/restore", {
    method: "POST", headers: { Cookie: foreign.cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: foreign.db });
  assert.equal(foreignResponse.status, 404);
  assert.equal(foreign.state.batches, 0);
});

test("AI Studio version restore rejects invalid snapshots and cross-origin requests", async () => {
  const { db, state, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Draft", status: "draft" }],
    versionRows: [{ id: "version-bad", business_id: "business-a", clone_id: "clone-a",
      version_number: 1, snapshot_json: '{"schemaVersion":9}' }]
  });
  const foreign = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions/version-bad/restore", {
    method: "POST", headers: { Cookie: cookie, Origin: "https://attacker.example", "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(foreign.status, 403);
  const invalid = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a/versions/version-bad/restore", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: "{}"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(invalid.status, 409);
  assert.equal(state.batches, 0);
});

test("AI Studio refuses to delete a draft that has immutable saved versions", async () => {
  const { db, state, cookie } = await authenticatedDb({
    cloneRows: [{ id: "clone-a", business_id: "business-a", name: "Remsy", status: "draft" }],
    versionRows: [{ id: "version-a", business_id: "business-a", clone_id: "clone-a",
      version_number: 1, snapshot_json: '{"schemaVersion":1}' }]
  });
  const response = await worker.fetch(new Request(base + "/account/businesses/business-a/ai-clones/clone-a", {
    method: "DELETE", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /immutable saved versions/);
  assert.equal(state.runs.length, 0);
});
