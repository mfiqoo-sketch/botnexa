import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;
const accountSecurityUrl = new URL("../account-security.js", import.meta.url).href;
const source = await (await import("node:fs/promises")).readFile(new URL("../worker.js", import.meta.url), "utf8");
const workerSource = source
  .replace('from "./account-security.js"', 'from "' + accountSecurityUrl + '"')
  .replace('from "./ai-studio-api.js"', 'from "' + new URL("../ai-studio-api.js", import.meta.url).href + '"')
  .replace('from "./workers-ai-provider.js"', 'from "' + new URL("../workers-ai-provider.js", import.meta.url).href + '"')
  .replace('from "./website-scan.js"', 'from "' + new URL("../website-scan.js", import.meta.url).href + '"');
const worker = (await import("data:text/javascript;base64," + Buffer.from(workerSource).toString("base64"))).default;

async function setup({ role = "owner", membership = true, businessActive = true, auditWriteFails = false } = {}) {
  const token = "E".repeat(43);
  const now = Date.now();
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            sql, values,
            async first() {
              calls.push({ kind: "first", sql, values });
              if (sql.includes("FROM account_sessions s JOIN users")) {
                return { user_id: "user-1", created_at: now - 1000, expires_at: now + 60000,
                  revoked_at: null, user_status: "active", email_verified_at: now - 2000 };
              }
              if (sql.includes("FROM business_memberships")) {
                return membership ? { user_id: "user-1", business_id: "biz-1", role } : null;
              }
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) {
                return businessActive ? { id: "biz-1", name: "Example Business" } : null;
              }
              return null;
            },
            async all() {
              calls.push({ kind: "all", sql, values });
              if (sql.includes("FROM business_data_export_events")) {
                return { results: [{
                  id: "event-1", userId: "user-1", offset: 0, pageSize: 500,
                  collectionCountsJson: '{"customers":3}', createdAt: now
                }] };
              }
              const count = values[1] === 0 ? 500 : 1;
              return { results: Array.from({ length: count }, (_, index) => ({
                id: "row-" + index, business_id: "biz-1", created_at: now - index
              })) };
            },
            async run() {
              calls.push({ kind: "run", sql, values });
              if (auditWriteFails) throw new Error("simulated audit write failure");
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  return { token, db, calls };
}

function req(token, method, path) {
  const headers = { Cookie: "bn_account=" + token };
  if (method !== "GET") {
    headers.Origin = "https://botnexa.test";
    headers["Content-Type"] = "application/json";
  }
  return new Request("https://botnexa.test" + path, { method, headers });
}
const path = "/account/businesses/biz-1/export";

test("business owner can export bounded business-scoped data collections", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.exportVersion, 1);
  assert.equal(result.scope, "single-business");
  assert.equal(result.offset, 0);
  assert.equal(result.pageSize, 500);
  assert.deepEqual(result.business, { id: "biz-1", name: "Example Business" });
  assert.equal(result.collections.customers.rows.length, 500);
  assert.equal(result.collections.customers.hasMore, true);
  assert.equal(result.collections.customers.nextOffset, 500);
  assert.equal(result.collections.messages.rows[0].business_id, "biz-1");
  const queries = calls.filter(call => call.kind === "all");
  assert.equal(queries.length, 13);
  const audit = calls.find(call => call.kind === "run");
  assert.ok(audit);
  assert.match(audit.sql, /INSERT INTO business_data_export_events/);
  assert.equal(audit.values[1], "biz-1");
  assert.equal(audit.values[2], "user-1");
  assert.equal(audit.values[3], 0);
  assert.equal(audit.values[4], 500);
  const counts = JSON.parse(audit.values[5]);
  assert.equal(counts.customers, 500);
  assert.equal(counts.messages, 500);
  assert.ok(queries.every(call =>
    /WHERE business_id = \? ORDER BY created_at DESC, id DESC LIMIT 500 OFFSET \?$/.test(call.sql) &&
    call.values.length === 2 && call.values[0] === "biz-1" && call.values[1] === 0
  ));
  assert.ok(result.limitations.some(item => /paginated independently/.test(item)));
});

test("business export is restricted to the owner role", async () => {
  const { token, db, calls } = await setup({ role: "admin" });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.kind === "all" || call.kind === "run"), false);
});

test("business export requires membership before reading business data", async () => {
  const { token, db, calls } = await setup({ membership: false });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.sql?.includes("FROM businesses") || call.kind === "all"), false);
});

test("inactive business cannot be exported", async () => {
  const { token, db, calls } = await setup({ businessActive: false });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 404);
  assert.equal(calls.some(call => call.kind === "all" || call.kind === "run"), false);
});

test("business export is read-only", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "POST", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 405);
  assert.equal(calls.some(call => call.kind === "all"), false);
});

test("business export supports the next bounded page offset", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "GET", path + "?offset=500"), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.offset, 500);
  assert.equal(result.collections.customers.hasMore, false);
  assert.equal(result.collections.customers.nextOffset, null);
  const queries = calls.filter(call => call.kind === "all");
  assert.ok(queries.every(call => call.values[0] === "biz-1" && call.values[1] === 500));
});

test("business export rejects malformed and excessive offsets before database access", async () => {
  const { token, db, calls } = await setup();
  const malformed = await worker.fetch(req(token, "GET", path + "?offset=1.5"), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(malformed.status, 400);
  const excessive = await worker.fetch(req(token, "GET", path + "?offset=1000001"), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(excessive.status, 400);
  assert.equal(calls.length, 0);
});

test("business export fails closed when its immutable audit event cannot be recorded", async () => {
  const { token, db, calls } = await setup({ auditWriteFails: true });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Business data export is temporarily unavailable." });
  assert.equal(calls.filter(call => call.kind === "run").length, 1);
});

test("business owner can review the bounded export audit history", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "GET", "/account/businesses/biz-1/export-events"), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.limit, 100);
  assert.equal(result.events.length, 1);
  assert.deepEqual(result.events[0].collectionCounts, { customers: 3 });
  assert.equal(result.events[0].userId, "user-1");
  const query = calls.find(call => call.kind === "all");
  assert.match(query.sql, /FROM business_data_export_events WHERE business_id = \? ORDER BY created_at DESC, id DESC LIMIT 100$/);
  assert.deepEqual(query.values, ["biz-1"]);
});

test("export audit history is owner-only and read-only", async () => {
  const path = "/account/businesses/biz-1/export-events";
  const { token, db, calls } = await setup({ role: "admin" });
  const denied = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(denied.status, 403);
  assert.equal(calls.some(call => call.kind === "all"), false);
  const readOnly = await worker.fetch(req(token, "POST", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(readOnly.status, 405);
});
