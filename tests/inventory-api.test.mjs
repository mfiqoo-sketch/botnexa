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

async function setup({ role = "owner", runError = null } = {}) {
  const token = "I".repeat(43);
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
              if (sql.includes("FROM business_memberships")) return { user_id: "user-1", business_id: "biz-1", role };
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) return { id: "biz-1" };
              if (sql.includes("FROM business_inventory WHERE id = ? AND business_id = ?")) return { id: "stock-1" };
              return null;
            },
            async all() {
              calls.push({ kind: "all", sql, values });
              return { results: [{ id: "stock-1", name: "Widget", quantity: 3 }] };
            },
            async run() {
              calls.push({ kind: "run", sql, values });
              if (runError) throw runError;
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  return { token, tokenHash: await hashSessionToken(token), db, calls };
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
const base = "/account/businesses/biz-1/inventory";

test("inventory list is tenant-scoped and bounded", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(req(token, "GET", base), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).inventory[0].id, "stock-1");
  const query = calls.find(call => call.kind === "all");
  assert.match(query.sql, /WHERE business_id = \?/);
  assert.match(query.sql, /LIMIT 500/);
  assert.deepEqual(query.values, ["biz-1"]);
});

test("staff cannot write inventory", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(req(token, "POST", base, {
    name: "Widget", quantity: 4
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.kind === "run"), false);
});

test("owner can create inventory with server-derived tenant and actor", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "POST", base, {
    name: "Widget", sku: "W-01", quantity: 2.5, unit: "pcs", unitPrice: 125.50
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 201);
  const insert = calls.find(call => call.kind === "run");
  assert.match(insert.sql, /INSERT INTO business_inventory/);
  assert.equal(insert.values[1], "biz-1");
  assert.equal(insert.values[2], "user-1");
  assert.equal(insert.values[5], 2.5);
  assert.equal(insert.values[7], 12550);
});

test("negative stock quantity is rejected before writing", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "POST", base, {
    name: "Widget", quantity: -1
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 400);
  assert.equal(calls.some(call => call.kind === "run"), false);
});

test("duplicate tenant SKU returns a conflict", async () => {
  const { token, db } = await setup({
    runError: new Error("UNIQUE constraint failed: business_inventory.business_id, business_inventory.sku")
  });
  const response = await worker.fetch(req(token, "POST", base, {
    name: "Widget", sku: "W-01", quantity: 1
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /SKU is already used/);
});

test("inventory update is constrained to the selected business and item", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "PUT", base + "/stock-1", {
    name: "Widget Updated", sku: "W-01", quantity: 6, unit: "pcs", unitPrice: 200
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const update = calls.find(call => call.kind === "run");
  assert.match(update.sql, /WHERE id = \? AND business_id = \?/);
  assert.deepEqual(update.values.slice(6), ["stock-1", "biz-1", "biz-1"]);
});
