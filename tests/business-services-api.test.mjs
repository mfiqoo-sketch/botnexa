import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin = "https://botnexa-api.test";
const businessId = "business-alpha";
const serviceId = "service-123";

function makeDatabase(options = {}) {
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
            return options.membership === undefined
              ? { user_id: "user-alpha", business_id: businessId, role: "owner" }
              : options.membership;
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

async function authenticatedRequest(path, method, body, headers = {}, db = makeDatabase(), accountAuthEnabled = true) {
  const token = createSessionToken();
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
    ...(accountAuthEnabled ? { ACCOUNT_AUTH_ENABLED: "true" } : {}),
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


test("services PUT updates only the selected active service in the selected business", async () => {
  const { response, db } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services/" + serviceId,
    "PUT",
    { name: "Battery repair", description: "Testing and repair", price: "2500.50" }
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, serviceId });
  const update = db.calls.find(call =>
    call.kind === "run" && call.query.includes("UPDATE business_services SET name")
  );
  assert.ok(update);
  assert.deepEqual(update.args.slice(0, 3), ["Battery repair", "Testing and repair", 250050]);
  assert.deepEqual(update.args.slice(-2), [serviceId, businessId]);
  assert.match(update.query, /WHERE id = \? AND business_id = \? AND active = 1/);
});

test("staff members can read services but cannot create, update, or deactivate them", async () => {
  const db = makeDatabase({
    membership: { user_id: "user-alpha", business_id: businessId, role: "staff" }
  });
  const { response, db: usedDb } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services",
    "POST",
    { name: "Restricted change", price: "100" },
    {},
    db
  );
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
  assert.equal(usedDb.calls.some(call => call.query.includes("INSERT INTO business_services")), false);
  assert.equal(usedDb.calls.some(call => call.query.includes("UPDATE business_services")), false);
});

test("users without membership cannot access another business service records", async () => {
  const db = makeDatabase({ membership: null });
  const { response, db: usedDb } = await authenticatedRequest(
    "/account/businesses/business-other/services",
    "GET",
    undefined,
    {},
    db
  );
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
  assert.equal(usedDb.calls.some(call => call.query.includes("FROM business_services")), false);
});

test("service price validation rejects negative, non-finite, and unsafe values before writes", async () => {
  for (const price of ["-1", "NaN", "Infinity", "90071992547410"]) {
    const { response, db } = await authenticatedRequest(
      "/account/businesses/" + businessId + "/services",
      "POST",
      { name: "Invalid price", price }
    );
    assert.equal(response.status, 400, "price " + price);
    assert.deepEqual(await response.json(), { error: "Invalid service price." });
    assert.equal(db.calls.some(call => call.query.includes("INSERT INTO business_services")), false);
  }
});

test("service API remains disabled by default before any database access", async () => {
  let databaseCalls = 0;
  const db = {
    prepare() {
      databaseCalls++;
      throw new Error("Disabled account routes must not access D1.");
    }
  };
  const { response } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services",
    "GET",
    undefined,
    {},
    db,
    false
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Account services are not enabled." });
  assert.equal(databaseCalls, 0);
});

test("staff members cannot update an existing service", async () => {
  const db = makeDatabase({
    membership: { user_id: "user-alpha", business_id: businessId, role: "staff" }
  });
  const { response, db: usedDb } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services/" + serviceId,
    "PUT",
    { name: "Unauthorized edit", description: "", price: "10" },
    {},
    db
  );
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
  assert.equal(usedDb.calls.some(call => call.query.includes("UPDATE business_services")), false);
});

test("staff members cannot deactivate an existing service", async () => {
  const db = makeDatabase({
    membership: { user_id: "user-alpha", business_id: businessId, role: "staff" }
  });
  const { response, db: usedDb } = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services/" + serviceId,
    "DELETE",
    {},
    {},
    db
  );
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
  assert.equal(usedDb.calls.some(call => call.query.includes("UPDATE business_services SET active = 0")), false);
});

test("service update and deactivation queries always include both resource and tenant identifiers", async () => {
  const update = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services/" + serviceId,
    "PUT",
    { name: "Tenant-safe edit", description: "Scoped", price: "15" }
  );
  assert.equal(update.response.status, 200);
  const updateQuery = update.db.calls.find(call => call.query.includes("UPDATE business_services SET name"));
  assert.match(updateQuery.query, /WHERE id = \? AND business_id = \? AND active = 1/);
  assert.deepEqual(updateQuery.args.slice(-2), [serviceId, businessId]);

  const deletion = await authenticatedRequest(
    "/account/businesses/" + businessId + "/services/" + serviceId,
    "DELETE",
    {}
  );
  assert.equal(deletion.response.status, 200);
  const deleteQuery = deletion.db.calls.find(call => call.query.includes("UPDATE business_services SET active = 0"));
  assert.match(deleteQuery.query, /WHERE id = \? AND business_id = \? AND active = 1/);
  assert.deepEqual(deleteQuery.args.slice(-2), [serviceId, businessId]);
});


test("service create and update stop oversized streamed bodies before database writes", async () => {
  for (const [method, path] of [
    ["POST", "/account/businesses/" + businessId + "/services"],
    ["PUT", "/account/businesses/" + businessId + "/services/" + serviceId]
  ]) {
    const db = makeDatabase();
    let cancelled = false;
    const body = new ReadableStream({
      pull(controller) {
        controller.enqueue(new Uint8Array(12 * 1024));
        controller.enqueue(new Uint8Array(1));
      },
      cancel() { cancelled = true; }
    });
    const token = createSessionToken();
    const request = new Request(origin + path, {
      method,
      headers: {
        Cookie: "bn_account=" + token,
        Origin: origin,
        "Content-Type": "application/json"
      },
      body,
      duplex: "half"
    });
    const response = await worker.fetch(request, {
      ACCOUNT_AUTH_ENABLED: "true",
      BOTNEXA_DB: db,
      __testTokenHash: await hashSessionToken(token)
    });
    assert.equal(response.status, 413, method);
    assert.deepEqual(await response.json(), { error: "Service data is too large." });
    assert.equal(cancelled, true, method);
    assert.equal(db.calls.some(call => call.kind === "run"), false, method);
  }
});
