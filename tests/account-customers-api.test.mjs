import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin = "https://botnexa-api.test";
const businessId = "business-alpha";
const customerId = "customer-123";

function makeDatabase(options = {}) {
  const calls = [];
  const now = Date.now();
  return {
    calls,
    prepare(query) {
      const statement = {
        query, args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          calls.push({ kind: "first", query, args: this.args });
          if (query.includes("FROM account_sessions s JOIN users u")) {
            return { user_id: "user-alpha", created_at: now - 1000, expires_at: now + 3600000,
              revoked_at: null, user_status: "active", email_verified_at: now - 2000 };
          }
          if (query.includes("FROM business_memberships")) {
            return options.membership === undefined
              ? { user_id: "user-alpha", business_id: businessId, role: "owner" }
              : options.membership;
          }
          if (query.includes("SELECT id FROM businesses")) return options.business || { id: businessId };
          if (query.includes("FROM business_orders")) return options.linkedOrder ? { id: "order-linked" } : null;
          return null;
        },
        async all() {
          calls.push({ kind: "all", query, args: this.args });
          if (query.includes("FROM business_customers")) {
            return { results: [{ id: customerId, name: "Customer One", email: "", phone: "", notes: "" }] };
          }
          return { results: [] };
        },
        async run() {
          calls.push({ kind: "run", query, args: this.args });
          if (options.writeError) throw new Error("D1 write failure");
          if (query.includes("DELETE FROM business_customers") && options.deleteChanges !== undefined) {
            return { meta: { changes: options.deleteChanges } };
          }
          return { meta: { changes: 1 } };
        }
      };
      return statement;
    }
  };
}

async function authenticatedRequest(path, method, body, options = {}) {
  const token = createSessionToken();
  const db = options.db || makeDatabase(options);
  const response = await worker.fetch(new Request(origin + path, {
    method,
    headers: {
      Cookie: "bn_account=" + token,
      ...(method !== "GET" ? { Origin: origin, "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  }), {
    ACCOUNT_AUTH_ENABLED: "true",
    BOTNEXA_DB: db,
    __testTokenHash: await hashSessionToken(token)
  });
  return { response, db };
}

test("customers GET is scoped to the selected business", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers", "GET"
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).customers[0].name, "Customer One");
  const query = db.calls.find(call => call.query.includes("FROM business_customers"));
  assert.deepEqual(query.args, [businessId]);
});

test("customers POST stores the authenticated creator and tenant ID", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers", "POST",
    { name: "New Customer", email: "customer@example.com", phone: "03001234567", notes: "Call back" }
  );
  assert.equal(response.status, 201);
  const insert = db.calls.find(call => call.query.includes("INSERT INTO business_customers"));
  assert.deepEqual(insert.args.slice(1, 3), [businessId, "user-alpha"]);
  assert.equal(insert.args[3], "New Customer");
  assert.equal(insert.args.at(-1), businessId);
});

test("customers PUT scopes update by customer and business IDs", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers/" + customerId, "PUT",
    { name: "Updated Customer", email: "", phone: "", notes: "" }
  );
  assert.equal(response.status, 200);
  const update = db.calls.find(call => call.query.includes("UPDATE business_customers"));
  assert.deepEqual(update.args.slice(-3), [customerId, businessId, businessId]);
});

test("staff may read customers but cannot create or update them", async () => {
  const membership = { user_id: "user-alpha", business_id: businessId, role: "staff" };
  const read = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers", "GET", undefined, { membership }
  );
  assert.equal(read.response.status, 200);
  const write = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers", "POST", { name: "Blocked" }, { membership }
  );
  assert.equal(write.response.status, 403);
});

test("customer writes reject foreign origins before database writes", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers", "POST",
    { name: "Blocked" }, { headers: { Origin: "https://attacker.example" } }
  );
  assert.equal(response.status, 403);
  assert.equal(db.calls.some(call => call.kind === "run"), false);
});

test("customer input limits and missing resource IDs are rejected", async () => {
  const invalid = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers", "POST",
    { name: " ".repeat(161) }
  );
  assert.equal(invalid.response.status, 400);
  const missingId = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers/" + customerId, "GET"
  );
  assert.equal(missingId.response.status, 404);
});

test("customer database failures return a controlled unavailable response", async () => {
  const { response } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers", "POST",
    { name: "Customer" }, { writeError: true }
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Customers cloud service is temporarily unavailable."
  });
});

test("customers DELETE is scoped to the customer and tenant and preserves linked orders", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers/" + customerId,
    "DELETE", undefined
  );
  assert.equal(response.status, 200);
  const deletion = db.calls.find(call => call.query.includes("DELETE FROM business_customers"));
  assert.deepEqual(deletion.args, [customerId, businessId, customerId, businessId]);
  assert.match(deletion.query, /NOT EXISTS \(SELECT 1 FROM business_orders/);
});

test("customers DELETE returns conflict when orders are linked", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers/" + customerId,
    "DELETE", undefined, { deleteChanges: 0, linkedOrder: true }
  );
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    error: "Customer has existing orders and cannot be deleted."
  });
  assert.equal(db.calls.some(call => call.query.includes("FROM business_orders")), true);
});

test("customers DELETE returns not found when no customer is deleted or linked", async () => {
  const { response } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers/" + customerId,
    "DELETE", undefined, { deleteChanges: 0 }
  );
  assert.equal(response.status, 404);
});

test("customers DELETE rejects staff and does not write", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/customers/" + customerId,
    "DELETE", undefined,
    { membership: { user_id: "user-alpha", business_id: businessId, role: "staff" } }
  );
  assert.equal(response.status, 403);
  assert.equal(db.calls.some(call => call.kind === "run"), false);
});
