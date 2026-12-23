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
