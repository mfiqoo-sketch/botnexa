import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const accountSecurityUrl = new URL("../account-security.js", import.meta.url).href;
const source = await (await import("node:fs/promises")).readFile(new URL("../worker.js", import.meta.url), "utf8");
const workerSource = source
  .replace('from "./account-security.js"', `from "${accountSecurityUrl}"`)
  .replace('from "./ai-studio-api.js"', `from "${new URL("../ai-studio-api.js", import.meta.url).href}"`)
  .replace('from "./workers-ai-provider.js"', `from "${new URL("../workers-ai-provider.js", import.meta.url).href}"`)
  .replace('from "./website-scan.js"', `from "${new URL("../website-scan.js", import.meta.url).href}"`);
const worker = (await import("data:text/javascript;base64," + Buffer.from(workerSource).toString("base64"))).default;
const { hashSessionToken } = await import(accountSecurityUrl);

async function setup({ role = "owner", businessActive = true, linkedOrder = false, changes = 1 } = {}) {
  const token = "C".repeat(43);
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              calls.push({ kind: "first", sql, values });
              if (sql.includes("FROM account_sessions s JOIN users")) {
                return { user_id: "user-1", created_at: now - 1000, expires_at: now + 60000,
                  revoked_at: null, user_status: "active", email_verified_at: now - 2000 };
              }
              if (sql.includes("FROM business_memberships")) {
                return role ? { user_id: "user-1", business_id: "business-1", role } : null;
              }
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) {
                return businessActive ? { id: "business-1" } : null;
              }
              if (sql.includes("FROM business_orders WHERE customer_id")) {
                return linkedOrder ? { id: "order-1" } : null;
              }
              return null;
            },
            async all() {
              calls.push({ kind: "all", sql, values });
              return { results: [{ id: "customer-1", name: "Test Customer" }] };
            },
            async run() {
              calls.push({ kind: "run", sql, values });
              return { meta: { changes } };
            }
          };
        }
      };
    }
  };
  return { token, tokenHash, db, calls };
}

function makeRequest(token, method = "GET", path = "/account/businesses/business-1/customers", body) {
  const headers = { Cookie: "bn_account=" + token };
  if (method !== "GET") {
    headers.Origin = "https://botnexa.test";
    headers["Content-Type"] = "application/json";
  }
  return new Request("https://botnexa.test" + path, {
    method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test("customer list is restricted to the authenticated business and bounded to 500", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(makeRequest(token), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).customers[0].id, "customer-1");
  const list = calls.find(call => call.kind === "all");
  assert.match(list.sql, /WHERE business_id = \?/);
  assert.match(list.sql, /ORDER BY updated_at DESC LIMIT 500/);
  assert.deepEqual(list.values, ["business-1"]);
});

test("staff can read customers but cannot create or modify them", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(makeRequest(token, "POST", undefined, {
    name: "New Customer"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.kind === "run"), false);
});

test("owner can create a customer using the authenticated tenant and actor", async () => {
  const { token, db, calls } = await setup({ role: "owner" });
  const response = await worker.fetch(makeRequest(token, "POST", "/account/businesses/business-1/customers", {
    name: "  New Customer  ", email: "new@example.test", phone: "123", notes: "First visit"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 201);
  const insert = calls.find(call => call.kind === "run");
  assert.match(insert.sql, /INSERT INTO business_customers/);
  assert.match(insert.sql, /SELECT \?, \?, \?, \?, \?, \?, \? WHERE EXISTS/);
  assert.equal(insert.values[1], "business-1");
  assert.equal(insert.values[2], "user-1");
  assert.equal(insert.values[3], "New Customer");
});

test("oversized customer fields are rejected before any write", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(makeRequest(token, "POST", "/account/businesses/business-1/customers", {
    name: "N".repeat(161)
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 400);
  assert.equal(calls.some(call => call.kind === "run"), false);
});

test("inactive business blocks customer creation", async () => {
  const { token, db, calls } = await setup({ businessActive: false });
  const response = await worker.fetch(makeRequest(token, "POST", "/account/businesses/business-1/customers", {
    name: "New Customer"
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 404);
  assert.equal(calls.some(call => call.kind === "run"), false);
});

test("customer linked to an order cannot be deleted", async () => {
  const { token, db, calls } = await setup({ linkedOrder: true, changes: 0 });
  const response = await worker.fetch(makeRequest(token, "DELETE",
    "/account/businesses/business-1/customers/customer-1"), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /existing orders/);
  const deletion = calls.find(call => call.kind === "run");
  assert.match(deletion.sql, /id = \? AND business_id = \?/);
  assert.match(deletion.sql, /NOT EXISTS \(SELECT 1 FROM business_orders/);
});

test("missing tenant membership is denied before customer data access", async () => {
  const { token, db, calls } = await setup({ role: null });
  const response = await worker.fetch(makeRequest(token), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.kind === "all"), false);
});
