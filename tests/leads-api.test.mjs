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

async function setup({ role = "owner", businessActive = true, leadExists = true, changes = 1 } = {}) {
  const token = "L".repeat(43);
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
              if (sql.includes("FROM business_memberships")) return { user_id: "user-1", business_id: "biz-1", role };
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) {
                return businessActive ? { id: "biz-1" } : null;
              }
              if (sql.includes("FROM business_leads WHERE id = ? AND business_id = ?")) {
                return leadExists ? { id: "lead-1", name: "Potential customer", status: "new" } : null;
              }
              return null;
            },
            async all() {
              calls.push({ kind: "all", sql, values });
              return { results: [{ id: "lead-1", name: "Potential customer", status: "new" }] };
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
  return { token, db, calls };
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
const base = "/account/businesses/biz-1/leads";
const validLead = { name: "Potential customer", email: "lead@example.test", phone: "12345", source: "website", status: "qualified", notes: "Asked about services" };

test("lead list is scoped to the authenticated business", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(req(token, "GET", base), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).leads[0].id, "lead-1");
  const query = calls.find(call => call.kind === "all");
  assert.match(query.sql, /FROM business_leads WHERE business_id = \?/);
  assert.deepEqual(query.values, ["biz-1"]);
});

test("staff can read but cannot create or update leads", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(req(token, "POST", base, validLead), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.kind === "run"), false);
});

test("owner creates a lead with server-derived tenant and actor", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "POST", base, validLead), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 201);
  const insert = calls.find(call => call.kind === "run");
  assert.match(insert.sql, /INSERT INTO business_leads/);
  assert.equal(insert.values[1], "biz-1");
  assert.equal(insert.values[2], "user-1");
  assert.equal(insert.values[3], "Potential customer");
  assert.equal(insert.values[7], "qualified");
});

test("invalid lead email and unsupported pipeline state are rejected before writing", async () => {
  for (const body of [{ ...validLead, email: "not-an-email" }, { ...validLead, status: "spam" }]) {
    const { token, db, calls } = await setup();
    const response = await worker.fetch(req(token, "POST", base, body), {
      ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
    });
    assert.equal(response.status, 400);
    assert.equal(calls.some(call => call.kind === "run"), false);
  }
});

test("lead update is constrained to selected business and lead", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "PUT", base + "/lead-1", validLead), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 200);
  const update = calls.find(call => call.kind === "run");
  assert.match(update.sql, /WHERE id = \? AND business_id = \?/);
  assert.deepEqual(update.values.slice(-3), ["lead-1", "biz-1", "biz-1"]);
});

test("lead detail lookup cannot expose another business record", async () => {
  const { token, db, calls } = await setup({ role: "staff", leadExists: false });
  const response = await worker.fetch(req(token, "GET", base + "/lead-foreign"), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 404);
  const lookup = calls.find(call => call.kind === "first" && call.sql.includes("FROM business_leads"));
  assert.deepEqual(lookup.values, ["lead-foreign", "biz-1"]);
});

test("inactive business cannot accept a new lead", async () => {
  const { token, db, calls } = await setup({ businessActive: false });
  const response = await worker.fetch(req(token, "POST", base, validLead), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 404);
  assert.equal(calls.some(call => call.kind === "run"), false);
});
