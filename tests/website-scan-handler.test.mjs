import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createSessionToken, hashSessionToken } from "../account-security.js";
import { handleWebsiteScanRequest } from "../website-scan.js";

globalThis.crypto ??= webcrypto;

const base = "https://botnexa-api.mfiqoo.workers.dev";
const pageHtml = "<html><head><title>Example Services</title><meta name=\"description\" content=\"Trusted local support\"></head><body><nav>Menu</nav><h1>Welcome</h1><p>" +
  "We provide reliable repair, installation and customer support services. ".repeat(3) +
  "</p><script>ignoreThis()</script></body></html>";

async function setup({ role = "owner", cloneUrl = "https://example.com/about", cloneStatus = "draft", insertChanges = 1 } = {}) {
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const writes = [];
  let currentCloneStatus = cloneStatus;
  const db = {
    prepare(sql) {
      let values = [];
      const statement = {
        bind(...args) { values = args; return statement; },
        async first() {
          if (sql.includes("FROM account_sessions s JOIN users u")) {
            assert.equal(values[0], tokenHash);
            return {
              user_id: "user-a",
              created_at: Date.now() - 1000,
              expires_at: Date.now() + 60_000,
              revoked_at: null,
              user_status: "active",
              email_verified_at: Date.now() - 2000
            };
          }
          if (sql.includes("FROM business_memberships")) {
            return { user_id: "user-a", business_id: "business-a", role };
          }
          if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) {
            return values[0] === "business-a" ? { id: "business-a" } : null;
          }
          if (sql.includes("FROM ai_clones WHERE business_id = ? AND id = ?")) {
            return values[0] === "business-a" && values[1] === "clone-a"
              ? { id: "clone-a", website_url: cloneUrl, status: currentCloneStatus }
              : null;
          }
          return null;
        },
        async run() {
          writes.push({ sql, values });
          const draftGuard = sql.includes("status='draft'");
          return { meta: { changes: draftGuard && currentCloneStatus !== "draft" ? 0 : insertChanges } };
        }
      };
      return statement;
    }
  };
  return { db, cookie: "bn_account=" + token, writes, setCloneStatus(value) { currentCloneStatus = value; } };
}

function makeRequest(cookie, headers = {}) {
  return new Request(base + "/account/businesses/business-a/ai-clones/clone-a/scan", {
    method: "POST",
    headers: { Cookie: cookie, Origin: base, ...headers }
  });
}

test("website scan rejects non-POST methods before account or D1 access", async () => {
  let dbCalls = 0;
  const db = { prepare() { dbCalls++; throw new Error("D1 must not be queried"); } };
  const request = new Request(base + "/account/businesses/business-a/ai-clones/clone-a/scan", {
    method: "GET",
    headers: { Origin: base }
  });
  const response = await handleWebsiteScanRequest(request, db, "business-a", "clone-a");
  assert.equal(response.status, 405);
  assert.equal(dbCalls, 0);
});

test("website scan rejects a cross-origin request before account or website access", async () => {
  const { db, cookie, writes } = await setup();
  const response = await handleWebsiteScanRequest(makeRequest(cookie, { Origin: "https://attacker.example" }), db, "business-a", "clone-a");
  assert.equal(response.status, 403);
  assert.equal(writes.length, 0);
});

test("website scan requires owner or admin membership", async () => {
  const { db, cookie, writes } = await setup({ role: "staff" });
  const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
  assert.equal(response.status, 403);
  assert.equal(writes.length, 0);
});

test("website scan stores bounded extracted content as tenant-scoped draft knowledge", async () => {
  const { db, cookie, writes } = await setup();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://example.com/about");
    assert.equal(options.redirect, "manual");
    return new Response(pageHtml, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
  };
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.success, true);
    assert.equal(result.pageTitle, "Example Services");
    assert.equal(writes.length, 1);
    assert.match(writes[0].sql, /INSERT INTO ai_knowledge_sources/);
    assert.ok(writes[0].values.includes("business-a"));
    assert.ok(writes[0].values.includes("clone-a"));
    assert.match(writes[0].sql, /source_type\s*,\s*title\s*,\s*content/);
    assert.match(writes[0].sql, /\x27text\x27/);
    assert.match(writes[0].values.find(value => typeof value === "string" && value.includes("Page text:")), /Welcome/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("website scan reports a deleted assistant when draft persistence inserts no row", async () => {
  const { db, cookie, writes } = await setup({ insertChanges: 0 });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(pageHtml, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" }
  });
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 404);
    assert.equal(writes.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("website scan does not save knowledge if assistant becomes active during fetch", async () => {
  const { db, cookie, writes, setCloneStatus } = await setup();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    setCloneStatus("active");
    return new Response(pageHtml, { status: 200, headers: { "Content-Type": "text/html" } });
  };
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 404);
    assert.equal(writes.length, 1);
    assert.match(writes[0].sql, /status='draft'/);
    assert.deepEqual(writes[0].values.slice(-2), ["clone-a", "business-a"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test("website scan refuses to modify an active assistant", async () => {
  const { db, cookie, writes } = await setup({ cloneStatus: "active" });
  let fetchCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { fetchCalls++; return new Response("should not fetch"); };
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 409);
    assert.equal(fetchCalls, 0);
    assert.equal(writes.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("website scan cancels cross-host redirect bodies and does not save knowledge", async () => {
  const { db, cookie, writes } = await setup();
  const originalFetch = globalThis.fetch;
  let bodyCancelled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode("redirect body")); },
    cancel() { bodyCancelled = true; }
  }), {
    status: 302,
    headers: { Location: "https://other.example/private" }
  });
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 422);
    assert.equal(bodyCancelled, true);
    assert.equal(writes.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("website scan enforces a ten-second outbound fetch timeout", async () => {
  const { db, cookie, writes } = await setup();
  const originalFetch = globalThis.fetch;
  const originalTimeout = AbortSignal.timeout;
  let timeoutMs = 0;
  let capturedOptions;
  AbortSignal.timeout = (milliseconds) => {
    timeoutMs = milliseconds;
    return new AbortController().signal;
  };
  globalThis.fetch = async (_url, options) => {
    capturedOptions = options;
    return new Response(pageHtml, { status: 200, headers: { "Content-Type": "text/html" } });
  };
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 201);
    assert.equal(timeoutMs, 10_000);
    assert.equal(capturedOptions.method, "GET");
    assert.equal(capturedOptions.redirect, "manual");
    assert.ok(capturedOptions.signal instanceof AbortSignal);
    assert.equal(writes.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    AbortSignal.timeout = originalTimeout;
  }
});

test("website scan fails closed when the outbound fetch times out", async () => {
  const { db, cookie, writes } = await setup();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    const error = new Error("The operation was aborted.");
    error.name = "TimeoutError";
    throw error;
  };
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 502);
    assert.equal(writes.length, 0);
    const result = await response.json();
    assert.match(result.error, /could not be reached/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});



test("website scan cancels an oversized response body when Content-Length exceeds the limit", async () => {
  const { db, cookie, writes } = await setup();
  const originalFetch = globalThis.fetch;
  let bodyCancelled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array([1, 2, 3])); },
    cancel() { bodyCancelled = true; }
  }), {
    status: 200,
    headers: { "Content-Type": "text/html", "Content-Length": String(1024 * 1024 + 1) }
  });
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 413);
    assert.equal(bodyCancelled, true);
    assert.equal(writes.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("website scan cancels a streamed response once its actual byte count exceeds the limit", async () => {
  const { db, cookie, writes } = await setup();
  const originalFetch = globalThis.fetch;
  let bodyCancelled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024));
      controller.enqueue(new Uint8Array([1]));
    },
    cancel() { bodyCancelled = true; }
  }), { status: 200, headers: { "Content-Type": "text/html" } });
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 413);
    assert.equal(bodyCancelled, true);
    assert.equal(writes.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("website scan cancels unsuccessful upstream response bodies", async () => {
  const { db, cookie, writes } = await setup();
  const originalFetch = globalThis.fetch;
  let bodyCancelled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode("temporary upstream error")); },
    cancel() { bodyCancelled = true; }
  }), { status: 503, headers: { "Content-Type": "text/html" } });
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 502);
    assert.equal(bodyCancelled, true);
    assert.equal(writes.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("website scan cancels non-HTML upstream response bodies", async () => {
  const { db, cookie, writes } = await setup();
  const originalFetch = globalThis.fetch;
  let bodyCancelled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode("not html")); },
    cancel() { bodyCancelled = true; }
  }), { status: 200, headers: { "Content-Type": "application/pdf" } });
  try {
    const response = await handleWebsiteScanRequest(makeRequest(cookie), db, "business-a", "clone-a");
    assert.equal(response.status, 422);
    assert.equal(bodyCancelled, true);
    assert.equal(writes.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
