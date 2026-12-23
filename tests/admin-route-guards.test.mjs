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
const workerModule = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const worker = workerModule.default;

const admin = {
  ADMIN_USERNAME: "test-admin",
  ADMIN_PASSWORD: "a-long-test-only-secret",
  BOTNEXA_ADMIN_LOGIN_LIMITER: { async limit() { return { success: true }; } }
};

test("Admin HTML pages require a valid session", async () => {
  for (const path of ["/admin", "/admin/", "/admin/customization"]) {
    const response = await worker.fetch(
      new Request("https://botnexa.test" + path),
      admin
    );
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assert.match(html, /BotNexa Admin/);
    assert.match(html, /name="password"/);
    assert.doesNotMatch(html, /Business Admin|Super Admin Customization/);
  }
});

test("all protected Admin APIs reject requests without a session", async () => {
  const cases = [
    ["/admin/api/pntr", "GET"],
    ["/admin/api/site-settings", "GET"],
    ["/admin/api/conversations", "GET"],
    ["/admin/api/businesses", "GET"],
    ["/admin/api/profile?businessId=synthetic-business", "GET"]
  ];
  for (const [path, method] of cases) {
    const response = await worker.fetch(
      new Request("https://botnexa.test" + path, { method }),
      admin
    );
    assert.equal(response.status, 401, path);
    assert.deepEqual(await response.json(), { error: "Unauthorized." });
  }
});

test("Admin page and logout routes reject unsupported methods", async () => {
  for (const path of ["/admin", "/admin/", "/admin/customization", "/admin/logout"]) {
    const response = await worker.fetch(
      new Request("https://botnexa.test" + path, { method: "DELETE" }),
      admin
    );
    assert.equal(response.status, 405, path);
  }
});


async function signedAdminCookie(payload) {
  const encoded = btoa(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(admin.ADMIN_PASSWORD),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signatureBytes = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(encoded)
  ));
  const signature = btoa(String.fromCharCode(...signatureBytes))
    .replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  return "bn_admin=" + encoded + "." + signature;
}

async function requestProtectedAdmin(cookie) {
  return worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
    headers: { Cookie: cookie }
  }), admin);
}

test("Admin rejects a tampered session signature", async () => {
  const valid = await signedAdminCookie({
    user: admin.ADMIN_USERNAME,
    iat: Date.now(),
    exp: Date.now() + 8 * 60 * 60 * 1000
  });
  const value = valid.slice("bn_admin=".length);
  const [payload, signature] = value.split(".");
  const changed = signature[0] === "A" ? "B" : "A";
  const response = await requestProtectedAdmin("bn_admin=" + payload + "." + changed + signature.slice(1));
  assert.equal(response.status, 401);
});

test("Admin rejects duplicate session cookies instead of choosing one", async () => {
  const valid = await signedAdminCookie({
    user: admin.ADMIN_USERNAME,
    iat: Date.now(),
    exp: Date.now() + 8 * 60 * 60 * 1000
  });
  const response = await requestProtectedAdmin("bn_admin=invalid; " + valid);
  assert.equal(response.status, 401);
});

test("Admin rejects a correctly signed but expired session", async () => {
  const now = Date.now();
  const expired = await signedAdminCookie({
    user: admin.ADMIN_USERNAME,
    iat: now - 9 * 60 * 60 * 1000,
    exp: now - 60 * 60 * 1000
  });
  const response = await requestProtectedAdmin(expired);
  assert.equal(response.status, 401);
});

test("Admin rejects a correctly signed session issued in the future", async () => {
  const now = Date.now();
  const future = await signedAdminCookie({
    user: admin.ADMIN_USERNAME,
    iat: now + 60 * 1000,
    exp: now + 9 * 60 * 60 * 1000
  });
  const response = await requestProtectedAdmin(future);
  assert.equal(response.status, 401);
});
