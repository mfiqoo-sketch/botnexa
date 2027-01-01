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

async function setup({ role = "owner", customerExists = true, invoiceStatus = "issued", totalMinor = 10000, paidMinor = 2500, batchChanges = [1, 1] } = {}) {
  const token = "V".repeat(43);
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
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) return { id: "biz-1" };
              if (sql.includes("FROM business_customers WHERE id = ? AND business_id = ?")) {
                return customerExists ? { id: "customer-1" } : null;
              }
              if (sql.includes("FROM business_invoices WHERE id = ? AND business_id = ?")) {
                return { id: "invoice-1", invoiceNumber: "INV-1", status: invoiceStatus, currency: "PKR", totalMinor };
              }
              if (sql.includes("SUM(amount_minor)")) return { paidMinor };
              return null;
            },
            async all() {
              calls.push({ kind: "all", sql, values });
              return { results: [] };
            }
          };
        }
      };
    },
    async batch(statements) {
      calls.push({ kind: "batch", statements });
      return batchChanges.map(changes => ({ meta: { changes } }));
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
const invoices = "/account/businesses/biz-1/invoices";
const payments = "/account/businesses/biz-1/payments";
const invoiceDraft = {
  invoiceNumber: "INV-100",
  customerId: "customer-1",
  notes: "Consulting work",
  discountMinor: 500,
  taxMinor: 200,
  items: [{ description: "Consulting", quantity: 2, unitPriceMinor: 3000 }]
};
const payment = { invoiceId: "invoice-1", amountMinor: 3000, paymentMethod: "cash", externalReference: "RCPT-100" };

test("owner creates a draft invoice with immutable line snapshot totals", async () => {
  const { token, db, calls } = await setup();
  const response = await worker.fetch(req(token, "POST", invoices, invoiceDraft), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.subtotalMinor, 6000);
  assert.equal(result.totalMinor, 5700);
  const batch = calls.find(call => call.kind === "batch");
  assert.equal(batch.statements.length, 2);
  assert.match(batch.statements[0].sql, /INSERT INTO business_invoices/);
  assert.match(batch.statements[1].sql, /INSERT INTO business_invoice_items/);
  assert.equal(batch.statements[0].values[1], "biz-1");
  assert.equal(batch.statements[0].values[2], "user-1");
});

test("staff cannot create invoices or record payments", async () => {
  const { token, db, calls } = await setup({ role: "staff" });
  const invoiceResponse = await worker.fetch(req(token, "POST", invoices, invoiceDraft), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(invoiceResponse.status, 403);
  const paymentResponse = await worker.fetch(req(token, "POST", payments, payment), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(paymentResponse.status, 403);
  assert.equal(calls.some(call => call.kind === "batch"), false);
});

test("cross-business customer reference is rejected before invoice batch", async () => {
  const { token, db, calls } = await setup({ customerExists: false });
  const response = await worker.fetch(req(token, "POST", invoices, invoiceDraft), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Customer not found in this business/);
  assert.equal(calls.some(call => call.kind === "batch"), false);
});

test("payment capture writes linked finance income and receipt in one batch", async () => {
  const { token, db, calls } = await setup({ paidMinor: 2500, totalMinor: 10000 });
  const response = await worker.fetch(req(token, "POST", payments, payment), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.paidMinor, 5500);
  assert.equal(result.remainingMinor, 4500);
  const batch = calls.find(call => call.kind === "batch");
  assert.equal(batch.statements.length, 2);
  assert.match(batch.statements[0].sql, /INSERT INTO business_finance_entries/);
  assert.match(batch.statements[0].sql, /'income', 'invoice_payment'/);
  assert.match(batch.statements[1].sql, /INSERT INTO business_payments/);
  assert.equal(batch.statements[0].values[1], "biz-1");
  assert.equal(batch.statements[1].values[1], "biz-1");
  assert.equal(batch.statements[1].values[2], "invoice-1");
});

test("draft invoice cannot receive a payment", async () => {
  const { token, db, calls } = await setup({ invoiceStatus: "draft" });
  const response = await worker.fetch(req(token, "POST", payments, payment), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /Only issued invoices/);
  assert.equal(calls.some(call => call.kind === "batch"), false);
});

test("payment exceeding remaining invoice balance is rejected", async () => {
  const { token, db, calls } = await setup({ paidMinor: 9000, totalMinor: 10000 });
  const response = await worker.fetch(req(token, "POST", payments, payment), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /exceeds the remaining invoice balance/);
  assert.equal(calls.some(call => call.kind === "batch"), false);
});

test("payment batch must insert both the ledger row and receipt", async () => {
  const { token, db } = await setup({ batchChanges: [1, 0] });
  const response = await worker.fetch(req(token, "POST", payments, payment), {
    ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /Payment could not be recorded/);
});
