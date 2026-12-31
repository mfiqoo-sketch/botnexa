import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const base = "https://botnexa-api.test";
async function request(path, method = "POST", headers = {}, body, env = {}) {
  return worker.fetch(new Request(base + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), { ACCOUNT_AUTH_ENABLED: "true", ...env });
}

test("email account routes remain disabled unless the account release gate is enabled", async () => {
  const response = await worker.fetch(new Request(base + "/account/register", { method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ email: "owner@example.com", password: "A-long-valid-password-2026!", businessName: "Example" }) }), {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Account services are not enabled." });
});
test("email routes reject cross-origin registration before touching account storage", async () => {
  const response = await request("/account/register", "POST", { Origin: "https://attacker.example", "Content-Type": "application/json" }, { email: "owner@example.com", password: "A-long-valid-password-2026!", businessName: "Example" });
  assert.equal(response.status, 403);
});
test("email routes require JSON request bodies", async () => {
  const response = await request("/account/request-password-reset", "POST", { Origin: base, "Content-Type": "text/plain" }, "not json");
  assert.equal(response.status, 415);
});
test("email routes fail closed when D1 and rate-limit configuration are absent", async () => {
  const response = await request("/account/register", "POST", { Origin: base, "Content-Type": "application/json" }, { email: "owner@example.com", password: "A-long-valid-password-2026!", businessName: "Example" });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Account service is temporarily unavailable." });
});
test("verification links do not reveal token validity when account storage is unavailable", async () => {
  const response = await request("/account/verify-email", "POST", { Origin: base, "Content-Type": "application/json" }, { token: "x".repeat(40) });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});
test("email routes reject unsupported methods without touching D1", async () => {
  const response = await request("/account/resend-verification", "GET", {}, undefined);
  assert.equal(response.status, 405);
});
test("registration and resent verification links both open the account confirmation page", () => {
  const workerSource = fs.readFileSync("worker.js", "utf8");
  const resendStart = workerSource.indexOf('if (path === "/account/resend-verification")');
  const resetStart = workerSource.indexOf('if (path === "/account/request-password-reset")', resendStart);
  assert.ok(resendStart >= 0 && resetStart > resendStart, "resend route source must exist");
  const resendHandler = workerSource.slice(resendStart, resetStart);
  assert.ok(resendHandler.includes('new URL("/account-login.html", env.PUBLIC_APP_URL)'), "resent verification must open the account page");
  assert.ok(resendHandler.includes('link.searchParams.set("verify", issued.token)'), "resent verification token must use the verify query parameter");
  assert.ok(!resendHandler.includes('new URL("/account/verify-email", env.PUBLIC_APP_URL)'), "verification token must not point to a POST-only endpoint");
});
