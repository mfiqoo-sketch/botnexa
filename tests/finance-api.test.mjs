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

async function setup({ role = "owner", businessActive = true, changes = 1 } = {}) {
  const token = "F".repeat(43);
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
              if (sql.includes("SUM(CASE WHEN entry_type")) return { incomeMinor: 12000, expenseMinor: 4500 };
              return null;
            },
            async all() {
              calls.push({ kind: "all", sql, values });
              return { results: [{ id: "entry-1", entryType: "income", amountMinor: 12000 }] };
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
const base = "/account/businesses/biz-1/finance";
const validEntry = { entryType: "expense", category: "utilities", description: "Electric bill", amountMinor: 250000 };

test("finance listing is business-scoped and totals are calculated in PKR minor units", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(req(token, "GET", base), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.summary.incomeMinor, 12000);
  assert.equal(result.summary.expenseMinor, 4500);
  assert.equal(result.summary.balanceMinor, 7500);
  assert.equal(result.summary.currency, "PKR");
  const entries = calls.find(call => call.kind === "all");
  assert.match(entries.sql, /FROM business_finance_entries WHERE business_id = \\?/);
  assert.deepEqual(entries.values, ["biz-1"]);
});

test("staff may read finance entries but cannot append ledger rows", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const response = await worker.fetch(req(token, "POST", base, validEntry), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.kind === "run"), false);
});

test("owner appends a validated tenant-scoped finance entry", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "POST", base, validEntry), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 201);
  const insert = calls.find(call => call.kind === "run");
  assert.match(insert.sql, /INSERT INTO business_finance_entries/);
  assert.match(insert.sql, /WHERE EXISTS \\(SELECT 1 FROM businesses/);
  assert.equal(insert.values[1], "biz-1");
  assert.equal(insert.values[2], "user-1");
  assert.equal(insert.values[3], "expense");
  assert.equal(insert.values[6], 250000);
});

test("invalid zero or fractional minor-unit amounts are rejected before writing", async () => {
  for (const amountMinor of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const { token, db, calls } = await setup();
    const response = await worker.fetch(req(token, "POST", base, { ...validEntry, amountMinor }), {
      ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
    });
    assert.equal(response.status, 400);
    assert.equal(calls.some(call => call.kind === "run"), false);
  }
});

test("inactive business cannot append finance records", async () => {
  const { token, db, calls } = await setup({ businessActive: false });
  const response = await worker.fetch(req(token, "POST", base, validEntry), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 404);
  assert.equal(calls.some(call => call.kind === "run"), false);
});

test("finance ledger is append-only at the API boundary", async () => {
  const { token, db } = await setup();
  const response = await worker.fetch(req(token, "PUT", base + "/entry-1", validEntry), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 405);
});
