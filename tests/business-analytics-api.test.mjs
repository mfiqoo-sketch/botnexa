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

async function setup({ role = "owner", membership = true, businessActive = true } = {}) {
  const token = "A".repeat(43);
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
              if (sql.includes("FROM business_memberships")) return membership ? { user_id: "user-1", business_id: "biz-1", role } : null;
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) return businessActive ? { id: "biz-1" } : null;
              if (sql.includes("conversationCount")) return { conversationCount: 7 };
              if (sql.includes("customerMessageCount")) return { messageCount: 18, customerMessageCount: 10, assistantMessageCount: 8 };
              if (sql.includes("orderCount")) return { orderCount: 5, completedOrderCount: 3, cancelledOrderCount: 1, orderValueMinor: 98765 };
              return null;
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
const path = "/account/businesses/biz-1/analytics";

test("business analytics returns conversation, message and order aggregates", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.conversations.total, 7);
  assert.equal(result.conversations.customerMessages, 10);
  assert.equal(result.conversations.assistantMessages, 8);
  assert.equal(result.orders.total, 5);
  assert.equal(result.orders.completed, 3);
  assert.equal(result.orders.cancelled, 1);
  assert.equal(result.orders.orderValueMinor, 98765);
  assert.equal(result.currency, "PKR");
  assert.match(result.limitations[0], /not collected revenue/);
  const aggregateQueries = calls.filter(call => call.sql.includes("FROM conversations") || call.sql.includes("FROM messages") || call.sql.includes("FROM business_orders"));
  assert.equal(aggregateQueries.length, 3);
  assert.ok(aggregateQueries.every(call => call.values.length === 1 && call.values[0] === "biz-1"));
});

test("staff can read business analytics", async () => {
  const { token, db } = await setup({ role: "staff" });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
});

test("analytics requires membership before aggregate queries", async () => {
  const { token, db, calls } = await setup({ membership: false });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.sql?.includes("FROM conversations") || call.sql?.includes("FROM messages") || call.sql?.includes("FROM business_orders")), false);
});

test("inactive business cannot expose analytics", async () => {
  const { token, db, calls } = await setup({ businessActive: false });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 404);
  assert.equal(calls.some(call => call.sql?.includes("FROM conversations") || call.sql?.includes("FROM messages") || call.sql?.includes("FROM business_orders")), false);
});

test("business analytics endpoint is read-only", async () => {
  const { token, db } = await setup();
  const response = await worker.fetch(req(token, "POST", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 405);
});
