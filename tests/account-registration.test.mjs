import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

import {
  registerAccount,
  hashOneTimeToken
} from "../account-security.js";

function database(batchResults = [1, 1, 1, 1]) {
  const statements = [];
  return {
    statements,
    async batch(items) {
      assert.equal(items.length, 4);
      return batchResults.map(changes => ({ meta: { changes } }));
    },
    prepare(sql) {
      return {
        bind(...values) {
          statements.push({ sql, values });
          return { sql, values };
        }
      };
    }
  };
}

test("registration creates pending user, business, owner membership and hashed verification token in one D1 batch", async () => {
  const db = database();
  const now = 1_800_000_000_000;
  const result = await registerAccount(
    "Owner@example.com",
    "A-long-registration-password-2026!",
    "Example Business",
    db,
    now
  );

  assert.ok(result);
  assert.match(result.userId, /^[0-9a-f-]{36}$/i);
  assert.match(result.businessId, /^[0-9a-f-]{36}$/i);
  assert.equal(result.businessName, "Example Business");
  assert.match(result.verificationToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(result.verificationExpiresAt, now + 86_400_000);
  assert.equal(db.statements.length, 4);

  const [user, business, membership, token] = db.statements;
  assert.match(user.sql, /INSERT INTO users/);
  assert.equal(user.values[1], "Owner@example.com");
  assert.equal(user.values[2], "owner@example.com");
  assert.match(user.values[3], /^pbkdf2-sha256\$310000\$/);
  assert.notEqual(user.values[3], "A-long-registration-password-2026!");
  assert.match(user.sql, /\x27pending\x27/);
  assert.equal(user.values[4], now);
  assert.equal(user.values[5], now);

  assert.match(business.sql, /INSERT INTO businesses/);
  assert.equal(business.values[1], "Example Business");

  assert.match(membership.sql, /INSERT INTO business_memberships/);
  assert.match(membership.sql, /\x27owner\x27/);
  assert.equal(membership.values[3], now);

  assert.match(token.sql, /INSERT INTO account_tokens/);
  assert.match(token.sql, /\x27verify_email\x27/);
  assert.match(token.values[0], /^[a-f0-9]{64}$/);
  assert.notEqual(token.values[0], result.verificationToken);
  assert.equal(token.values[1], result.userId);
  assert.equal(token.values[2], now);
  assert.equal(token.values[3], now + 86_400_000);
  assert.equal(await hashOneTimeToken(result.verificationToken), token.values[0]);
});

test("registration rejects invalid fields before touching D1", async () => {
  const db = database();
  assert.equal(await registerAccount("bad-email", "A-long-registration-password-2026!", "Business", db), null);
  assert.equal(await registerAccount("owner@example.com", "short", "Business", db), null);
  assert.equal(await registerAccount("owner@example.com", "A-long-registration-password-2026!", "", db), null);
  assert.equal(await registerAccount("owner@example.com", "A-long-registration-password-2026!", "x".repeat(161), db), null);
  assert.equal(db.statements.length, 0);
});

test("registration reports an incomplete transactional batch as failure", async () => {
  const db = database([1, 1, 0, 1]);
  const result = await registerAccount(
    "owner@example.com",
    "A-long-registration-password-2026!",
    "Example Business",
    db,
    1_800_000_000_000
  );
  assert.equal(result, null);
});


test("registration fails closed when the atomic D1 batch throws", async () => {
  const db = {
    prepare(sql) {
      return { bind() { return { sql }; } };
    },
    async batch() {
      throw new Error("D1 unavailable");
    }
  };
  const result = await registerAccount(
    "owner@example.com",
    "A-long-registration-password-2026!",
    "Example Business",
    db,
    1_800_000_000_000
  );
  assert.equal(result, null);
});
