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

async function setup({ role = "owner", customerExists = true, inventoryExists = true, orderExists = true, runError = null } = {}) {
  const token = "O".repeat(43);
  const now = Date.now();
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) {
          const statement = { sql, values };
          return {
            ...statement,
            async first() {
              calls.push({ kind: "first", sql, values });
              if (sql.includes("FROM account_sessions s JOIN users")) {
                return { user_id: "user-1", created_at: now - 1000, expires_at: now + 60000,
                  revoked_at: null, user_status: "active", email_verified_at: now - 2000 };
              }
              if (sql.includes("FROM business_memberships")) {
                return { user_id: "user-1", business_id: "biz-1", role };
              }
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) return { id: "biz-1" };
              if (sql.includes("FROM business_customers WHERE id = ? AND business_id = ?")) {
                return customerExists ? { id: "customer-1" } : null;
              }
              if (sql.includes("FROM business_inventory WHERE id = ? AND business_id = ?")) {
                return inventoryExists ? { id: "stock-1" } : null;
              }
              if (sql.includes("FROM business_orders WHERE id = ? AND business_id = ?")) {
                return orderExists ? { id: "order-1", orderNumber: "ORD-1" } : null;
              }
              return null;
            },
            async all() {
              calls.push({ kind: "all", sql, values });
              return { results: sql.includes("FROM business_order_items") ? [{ id: "line-1", description: "Widget" }] : [{ id: "order-1", orderNumber: "ORD-1" }] };
            },
            async run() {
              calls.push({ kind: "run", sql, values });
              if (runError) throw runError;
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    },
    async batch(statements) {
      calls.push({ kind: "batch", statements });
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
  return { token, db, calls, tokenHash: await hashSessionToken(token) };
}

function req(token, method, path, body) {
  const headers = { Cookie: "bn_account=" + token };
  if (method !== "GET") {
    headers.Origin = "https://botnexa.test";
    headers["Content-Type"] = "application/json";
  }
  return new Request("https://botnexa.test" + path, {
    method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}
const base = "/account/businesses/biz-1/orders";
const validOrder = {
  orderNumber: "ORD-100",
  customerId: "customer-1",
  notes: "Test order",
  items: [{ description: "Widget", inventoryId: "stock-1", quantity: 2, unitPriceMinor: 1250 }]
};

test("order list is tenant-scoped and staff can read", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(req(token, "GET", base), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).orders[0].id, "order-1");
  const query = calls.find(call => call.kind === "all");
  assert.match(query.sql, /FROM business_orders WHERE business_id = \?/);
  assert.deepEqual(query.values, ["biz-1"]);
});

test("staff cannot create orders and no batch is written", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(req(token, "POST", base, validOrder), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.kind === "batch"), false);
});

test("owner creates an order with tenant-scoped immutable line snapshot", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "POST", base, validOrder), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.totalMinor, 2500);
  const batch = calls.find(call => call.kind === "batch");
  assert.equal(batch.statements.length, 2);
  assert.match(batch.statements[0].sql, /INSERT INTO business_orders/);
  assert.match(batch.statements[1].sql, /INSERT INTO business_order_items/);
  assert.equal(batch.statements[0].values[1], "biz-1");
  assert.equal(batch.statements[0].values[2], "user-1");
  assert.equal(batch.statements[1].values[1], "biz-1");
  assert.equal(batch.statements[1].values[5], 2);
  assert.equal(batch.statements[1].values[6], 1250);
  assert.equal(batch.statements[1].values[7], 2500);
});

test("cross-business customer reference is rejected before batch write", async () => {
  const { token, db, calls } = await setup({ customerExists: false });
  const response = await worker.fetch(req(token, "POST", base, validOrder), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Customer not found in this business/);
  assert.equal(calls.some(call => call.kind === "batch"), false);
});

test("cross-business inventory reference is rejected before batch write", async () => {
  const { token, db, calls } = await setup({ inventoryExists: false });
  const response = await worker.fetch(req(token, "POST", base, validOrder), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /belongs to another business/);
  assert.equal(calls.some(call => call.kind === "batch"), false);
});

test("order detail lookup is constrained to the selected business", async () => {
  const { token, db, calls } = await setup({ role: "staff", orderExists: false });
  const response = await worker.fetch(req(token, "GET", base + "/order-foreign"), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 404);
  const lookup = calls.find(call => call.kind === "first" && call.sql.includes("FROM business_orders"));
  assert.deepEqual(lookup.values, ["order-foreign", "biz-1"]);
});

test("owner order status update is tenant-scoped", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "PUT", base + "/order-1", { status: "confirmed" }), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 200);
  const update = calls.find(call => call.kind === "run");
  assert.match(update.sql, /WHERE id = \\? AND business_id = \\?/);
  assert.deepEqual(update.values.slice(4), ["order-1", "biz-1"]);
});

test("invalid database order transition is returned as conflict", async () => {
  const { token, db } = await setup({ runError: new Error("invalid_order_status_transition") });
  const response = await worker.fetch(req(token, "PUT", base + "/order-1", { status: "completed" }), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /Invalid order status transition/);
});

test("order detail lookup is constrained to the selected business", async () => {
  const { token, db, calls } = await setup({ role: "staff", orderExists: false });
  const response = await worker.fetch(req(token, "GET", base + "/order-foreign"), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 404);
  const lookup = calls.find(call => call.kind === "first" && call.sql.includes("FROM business_orders"));
  assert.deepEqual(lookup.values, ["order-foreign", "biz-1"]);
});

test("owner order status update is tenant-scoped", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "PUT", base + "/order-1", { status: "confirmed" }), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 200);
  const update = calls.find(call => call.kind === "run");
  assert.match(update.sql, /WHERE id = \\? AND business_id = \\?/);
  assert.deepEqual(update.values.slice(4), ["order-1", "biz-1"]);
});

test("invalid database order transition is returned as conflict", async () => {
  const { token, db } = await setup({ runError: new Error("invalid_order_status_transition") });
  const response = await worker.fetch(req(token, "PUT", base + "/order-1", { status: "completed" }), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /Invalid order status transition/);
});

test("invalid empty order lines are rejected before batch write", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "POST", base, { ...validOrder, items: [] }), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 400);
  assert.equal(calls.some(call => call.kind === "batch"), false);
});
