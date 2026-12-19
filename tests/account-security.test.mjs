import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const {
  hashPassword,
  verifyPassword,
  createSessionToken,
  hashSessionToken
} = await import("../account-security.js");

test("password hash verifies only the original password", async () => {
  const password = "A-long-test-password-2026!";
  const stored = await hashPassword(password);
  assert.match(stored, /^pbkdf2-sha256\$310000\$/);
  assert.equal(await verifyPassword(password, stored), true);
  assert.equal(await verifyPassword("A-different-password-2026!", stored), false);
});

test("password hashing rejects weak or oversized input", async () => {
  await assert.rejects(() => hashPassword("short"));
  await assert.rejects(() => hashPassword("x".repeat(257)));
  assert.equal(await verifyPassword("anything", "not-a-valid-hash"), false);
});

test("session tokens are random and only a SHA-256 digest is stored", async () => {
  const first = createSessionToken();
  const second = createSessionToken();
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first, second);
  const digest = await hashSessionToken(first);
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.notEqual(digest, first);
  assert.equal(await hashSessionToken(first), digest);
  await assert.rejects(() => hashSessionToken("not-a-session-token"));
});
