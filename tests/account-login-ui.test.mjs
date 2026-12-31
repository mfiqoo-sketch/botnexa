import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("account sign-in interface posts same-origin JSON to the protected account login route", () => {
  const page = fs.readFileSync("public/account-login.html", "utf8");
  assert.match(page, /id="email"[^>]*type="email"/);
  assert.match(page, /id="password"[^>]*type="password"/);
  assert.match(page, /autocomplete="current-password"/);
  assert.match(page, /fetch\("\/account\/login"/);
  assert.match(page, /credentials:\s*"same-origin"/);
  assert.match(page, /"Content-Type":\s*"application\/json"/);
  assert.match(page, /data\.authenticated\s*===\s*true/);
  assert.match(page, /Account sign-in is not enabled yet/);
  assert.doesNotMatch(page, /localStorage|sessionStorage|document\.cookie/);
});

test("account sign-in interface has accessible status messaging and responsive viewport metadata", () => {
  const page = fs.readFileSync("public/account-login.html", "utf8");
  assert.match(page, /name="viewport"/);
  assert.match(page, /role="status"/);
  assert.match(page, /aria-live="polite"/);
  assert.match(page, /:focus/);
  assert.match(page, /@media|width:min\(100%,420px\)/);
});

test("account interface exposes registration, verification resend, and password recovery workflows", () => {
  const page = fs.readFileSync("public/account-login.html", "utf8");
  for (const id of ["register-form", "resend-form", "reset-request-form", "reset-form", "verification-message"]) {
    assert.ok(page.includes('id="' + id + '"'), "Missing account workflow: " + id);
  }
  for (const route of ["/account/register", "/account/verify-email", "/account/resend-verification", "/account/request-password-reset", "/account/reset-password"]) {
    assert.ok(page.includes(route), "Missing account route: " + route);
  }
});
