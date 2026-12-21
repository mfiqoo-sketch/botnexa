import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin = "https://botnexa-api.test";
const businessId = "business-alpha";
const serviceId = "service-123";

function makeDatabase() {
  const calls = [];
  const now = Date.now();
  return {
    calls,
    prepare(query) {
      const statement = {
        query,
        args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          calls.push({ kind: "first", query, args: this.args });
          if (query.includes("FROM account_sessions s JOIN users u")) {
            return {
              user_id: "user-alpha",
              created_at: now - 1000,
              expires_at: now + 60 * 60 * 1000,
              revoked_at: null,
              user_status: "active",
              email_verified_at: now - 2000
            };
          }
          if (query.includes("FROM business_memberships")) {
            return { user_id: "user-alpha", business_id: businessId, role: "owner" };
          }
          if (query.includes("SELECT id FROM businesses")) return { id: businessId };
          return null;
        },
        async all() {
          calls.push({ kind: "all", query, args: this.args });
          if (query.includes("FROM business_services")) {
            return { results: [{ id: serviceId, name: "Inverter repair", priceMinor: 125000, currency: "PKR", active: 1 }] };
          }
          return { results: [] };
        },
        async run() {
          calls.push({ kind: "run", query, args: this.args });
          return { meta: { changes: 1 } };
        }
      };
      return statement;
    }
  };
}

async function authenticatedRequest(path, method, body, headers = {}) {
  const token = createSessionToken();
  const db = makeDatabase();
  const request = new Request(origin + path, {
    method,
    headers: {
      Cookie: "bn_account=" + token,
      ...(method !== "GET" ? { Origin: origin, "Content-Type": "application/json" } : {}),
      ...headers
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  return { response: await worker.fetch(request, {
    ACCOUNT_AUTH_ENABLED: "true",
    BOTNEXA_DB: db,
    // Authentication checks the hashed cookie; the mock returns an active,
    // verified session for this test token.
    __testTokenHash: await hashSessionToken(token)
  }), db };
}

test("services GET is scoped to the authenticated business", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services", "GET"
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.services.length, 1);
  assert.equal(data.services[0].name, "Inverter repair");
  const serviceQuery = db.calls.find(call => call.query.includes("FROM business_services"));
  assert.deepEqual(serviceQuery.args, [businessId]);
});

test("services POST stores exact PKR minor units and authenticated creator", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services",
    "POST",
    { name: "Inverter repair", description: "Bench inspection", price: "1250.00" }
  );
  assert.equal(response.status, 201);
  const insert = db.calls.find(call => call.kind === "run" && call.query.includes("INSERT INTO business_services"));
  assert.ok(insert);
  assert.deepEqual(insert.args.slice(1, 6), [
    businessId, "user-alpha", "Inverter repair", "Bench inspection", 125000
  ]);
});

test("services DELETE soft-deactivates only the requested tenant record", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services/" + serviceId,
    "DELETE",
    {}
  );
  assert.equal(response.status, 200);
  const update = db.calls.find(call => call.kind === "run" && call.query.includes("UPDATE business_services SET active = 0"));
  assert.ok(update);
  assert.deepEqual(update.args.slice(1), [serviceId, businessId]);
});

test("cross-origin service writes are rejected", async () => {
  const token = createSessionToken();
  const db = makeDatabase();
  const request = new Request(origin + "/account/businesses/" + businessId + "/services", {
    method: "POST",
    headers: {
      Cookie: "bn_account=" + token,
      Origin: "https://attacker.example",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ name: "Injected", price: 1 })
  });
  const response = await worker.fetch(request, { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.equal(db.calls.some(call => call.query.includes("INSERT INTO business_services")), false);
});

test("service API rejects unsupported methods", async () => {
  const response = await worker.fetch(new Request(
    origin + "/account/businesses/" + businessId + "/services", { method: "PATCH" }
  ), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: makeDatabase() });
  assert.equal(response.status, 405);
});
