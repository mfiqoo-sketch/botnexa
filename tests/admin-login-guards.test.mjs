import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const workerPath = new URL("../worker.js", import.meta.url);
const accountSecurityUrl = new URL("../account-security.js", import.meta.url).href;
const aiStudioApiUrl = new URL("../ai-studio-api.js", import.meta.url).href;
const source = (await (await import("node:fs/promises")).readFile(workerPath, "utf8")).replace(
  'from "./account-security.js"',
  `from "${accountSecurityUrl}"`
).replace(
  'from "./ai-studio-api.js"',
  `from "${aiStudioApiUrl}"`
);
const worker = (await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))).default;

const credentials = {
  ADMIN_USERNAME: "test-admin",
  ADMIN_PASSWORD: "test-only-password",
  BOTNEXA_ADMIN_LOGIN_LIMITER: { async limit() { return { success: true }; } }
};

function loginRequest({ headers = {}, body = "username=test-admin&password=test-only-password", contentType = "application/x-www-form-urlencoded" } = {}) {
  return new Request("https://botnexa.test/admin/login", {
    method: "POST",
    headers: {
      Origin: "https://botnexa.test",
      "CF-Connecting-IP": "203.0.113.25",
      "Content-Type": contentType,
      ...headers
    },
    body
  });
}

test("Admin login rejects missing and foreign origin signals before rate limiting", async () => {
  let limiterCalls = 0;
  const env = {
    ...credentials,
    BOTNEXA_ADMIN_LOGIN_LIMITER: { async limit() { limiterCalls++; return { success: true }; } }
  };
  for (const headers of [
    { Origin: "null" },
    { Origin: "https://attacker.example" },
    { Origin: "https://attacker.example", "Sec-Fetch-Site": "cross-site", Referer: "https://attacker.example/login" }
  ]) {
    const response = await worker.fetch(loginRequest({ headers }), env);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Login request was not accepted/);
  }
  assert.equal(limiterCalls, 0);
});

test("Admin login accepts same-origin Fetch Metadata or Referer fallback", async () => {
  for (const headers of [
    { Origin: "null", "Sec-Fetch-Site": "same-origin" },
    { Origin: "null", Referer: "https://botnexa.test/admin/login" }
  ]) {
    const response = await worker.fetch(loginRequest({ headers }), credentials);
    assert.equal(response.status, 302);
    assert.match(response.headers.get("Set-Cookie") || "", /^bn_admin=/);
  }
});

test("Admin login fails closed when its dedicated limiter is missing or throws", async () => {
  const missing = { ADMIN_USERNAME: credentials.ADMIN_USERNAME, ADMIN_PASSWORD: credentials.ADMIN_PASSWORD };
  const failed = {
    ...credentials,
    BOTNEXA_ADMIN_LOGIN_LIMITER: { async limit() { throw new Error("synthetic limiter outage"); } }
  };
  for (const env of [missing, failed]) {
    const response = await worker.fetch(loginRequest(), env);
    assert.equal(response.status, 503);
    assert.match(await response.text(), /temporarily unavailable/i);
  }
});

test("Admin login returns 429 and Retry-After when the dedicated limiter blocks", async () => {
  const env = {
    ...credentials,
    BOTNEXA_ADMIN_LOGIN_LIMITER: { async limit() { return { success: false }; } }
  };
  const response = await worker.fetch(loginRequest(), env);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
  assert.match(await response.text(), /Too many login attempts/);
});

test("Admin login rejects unsupported content types and duplicate credential fields", async () => {
  const unsupported = await worker.fetch(loginRequest({ contentType: "application/json" }), credentials);
  assert.equal(unsupported.status, 415);

  const duplicate = await worker.fetch(loginRequest({
    body: "username=test-admin&username=attacker&password=test-only-password"
  }), credentials);
  assert.equal(duplicate.status, 200);
  assert.match(await duplicate.text(), /Login request was not accepted/);
});
