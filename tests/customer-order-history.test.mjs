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

async function setup({ role = "staff", membership = true, businessActive = true, customerExists = true } = {}) {
  const token = "H".repeat(43);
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
                return businessActive ? { id: "biz-1" } : null;
              }
              if (sql.includes("FROM business_customers WHERE id = ? AND business_id = ?")) {
                return customerExists ? { id: "customer-1" } : null;
              }
              return null;
            },
            async all() {
              calls.push({ kind: "all", sql, values });
              return { results: [{ id: "order-1", orderNumber: "ORD-1", status: "completed", totalMinor: 5500 }] };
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
const path = "/account/businesses/biz-1/customers/customer-1/orders";

test("staff can read customer order history scoped to business and customer", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.orders[0].id, "order-1");
  const query = calls.find(call => call.kind === "all");
  assert.match(query.sql, /FROM business_orders WHERE business_id = \? AND customer_id = \?/);
  assert.deepEqual(query.values, ["biz-1", "customer-1"]);
});

test("customer order history rejects a customer from another business", async () => {
  const { token, db, calls } = await setup({ customerExists: false });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 404);
  assert.equal(calls.some(call => call.kind === "all"), false);
});

test("customer order history requires business membership before customer lookup", async () => {
  const { token, db, calls } = await setup({ membership: false });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.sql?.includes("FROM business_customers")), false);
});

test("inactive business cannot expose customer order history", async () => {
  const { token, db, calls } = await setup({ businessActive: false });
  const response = await worker.fetch(req(token, "GET", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 404);
  assert.equal(calls.some(call => call.sql?.includes("FROM business_customers")), false);
});

test("customer order history is read-only", async () => {
  const { token, db } = await setup();
  const response = await worker.fetch(req(token, "POST", path), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 405);
});
