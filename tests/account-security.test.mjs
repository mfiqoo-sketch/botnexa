import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const {
  hashPassword,
  verifyPassword,
  createSessionToken,
  hashSessionToken,
  createOneTimeToken,
  hashOneTimeToken,
  buildAccountSessionCookie,
  clearAccountSessionCookie,
  readAccountSessionToken,
  createAccountSession
} = await import("../account-security.js");

test("password hash verifies only the original password", async () => {
  const password = "A-long-test-password-2026!";
  const stored = await hashPassword(password);
  assert.match(stored, /^pbkdf2-sha256\$310000\$/);
  assert.equal(await verifyPassword(password, stored), true);
  assert.equal(await verifyPassword("A-different-password-2026!", stored), false);
  assert.equal(await verifyPassword("short", stored), false);
  assert.equal(await verifyPassword("x".repeat(257), stored), false);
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


test("account session cookie reader rejects missing, duplicate and malformed tokens", async () => {
  const token = createSessionToken();
  assert.equal(readAccountSessionToken(`theme=dark; bn_account=${token}`), token);
  assert.equal(readAccountSessionToken("theme=dark"), null);
  assert.equal(readAccountSessionToken(`bn_account=${token}; bn_account=${token}`), null);
  assert.equal(readAccountSessionToken("bn_account=short"), null);
  assert.equal(readAccountSessionToken("bn_account=bad.token.value"), null);
  assert.equal(readAccountSessionToken("x".repeat(8193)), null);
});

test("account session cookies enforce Secure HttpOnly SameSite and bounded lifetime", async () => {
  const token = createSessionToken();
  const cookie = buildAccountSessionCookie(token, 28_800);
  assert.equal(cookie, `bn_account=${token}; Max-Age=28800; Path=/; Secure; HttpOnly; SameSite=Strict`);
  assert.equal(clearAccountSessionCookie(), "bn_account=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict");
  assert.throws(() => buildAccountSessionCookie("bad", 3600));
  assert.throws(() => buildAccountSessionCookie(token, 0));
  assert.throws(() => buildAccountSessionCookie(token, 604801));
  assert.throws(() => buildAccountSessionCookie(token, 1.5));
});

test("one-time account tokens are random and only their SHA-256 hashes are stored", async () => {
  const first = createOneTimeToken();
  const second = createOneTimeToken();
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first, second);
  const digest = await hashOneTimeToken(first);
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.notEqual(digest, first);
  assert.equal(await hashOneTimeToken(first), digest);
  await assert.rejects(() => hashOneTimeToken("short"));
});

test("one-time token records require the expected purpose, unused state, and future expiry", async () => {
  const { isOneTimeTokenRecordActive } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  const valid = { purpose: "verify_email", created_at: now - 60_000, consumed_at: null, expires_at: now + 60_000 };
  assert.equal(isOneTimeTokenRecordActive(valid, "verify_email", now), true);
  assert.equal(isOneTimeTokenRecordActive(valid, "password_reset", now), false);
  assert.equal(isOneTimeTokenRecordActive({ ...valid, consumed_at: now - 1 }, "verify_email", now), false);
  assert.equal(isOneTimeTokenRecordActive({ ...valid, expires_at: now }, "verify_email", now), false);
  assert.equal(isOneTimeTokenRecordActive({ ...valid, expires_at: "later" }, "verify_email", now), false);
  assert.equal(isOneTimeTokenRecordActive({ ...valid, created_at: "earlier" }, "verify_email", now), false);
  assert.equal(isOneTimeTokenRecordActive({ ...valid, expires_at: valid.created_at }, "verify_email", now), false);
  assert.equal(isOneTimeTokenRecordActive({ ...valid, expires_at: valid.created_at + 86400001 }, "verify_email", now), false);
  const resetValid = { ...valid, purpose: "password_reset", expires_at: now + 60_000 };
  assert.equal(isOneTimeTokenRecordActive(resetValid, "password_reset", now), true);
  assert.equal(isOneTimeTokenRecordActive({ ...resetValid, expires_at: resetValid.created_at + 3600001 }, "password_reset", now), false);
  assert.equal(isOneTimeTokenRecordActive({ ...valid, created_at: now + 1 }, "verify_email", now), false);
  assert.equal(isOneTimeTokenRecordActive(null, "verify_email", now), false);
  assert.equal(isOneTimeTokenRecordActive(valid, "unknown", now), false);
});

test("session records require active verified users and an unexpired unrevoked session", async () => {
  const { isSessionRecordActive } = await import("../account-security.js");
  const now = Date.parse("2026-12-19T12:00:00Z");
  const valid = {
    created_at: now - 60_000,
    expires_at: now + 60_000,
    revoked_at: null,
    user_status: "active",
    email_verified_at: now - 86_400_000
  };
  assert.equal(isSessionRecordActive(valid, now), true);
  assert.equal(isSessionRecordActive({ ...valid, expires_at: now - 1 }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, revoked_at: now - 1000 }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, user_status: "pending" }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, email_verified_at: null }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, email_verified_at: "yesterday" }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, created_at: "yesterday" }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, expires_at: "tomorrow" }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, expires_at: valid.created_at }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, expires_at: valid.created_at + 604800001 }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, created_at: now + 1 }, now), false);
  assert.equal(isSessionRecordActive({ ...valid, email_verified_at: now + 1 }, now), false);
  assert.equal(isSessionRecordActive(valid, now + 0.5), false);
  assert.equal(isSessionRecordActive(null, now), false);
});

test("business authorization requires exact business membership and an allowed role", async () => {
  const { membershipAllowsBusiness } = await import("../account-security.js");
  const membership = { user_id: "user-a", business_id: "business-a", role: "owner" };
  assert.equal(membershipAllowsBusiness(membership, "user-a", "business-a", ["owner", "admin"]), true);
  assert.equal(membershipAllowsBusiness(membership, "user-b", "business-a", ["owner", "admin"]), false);
  assert.equal(membershipAllowsBusiness(membership, "user-a", "business-b", ["owner", "admin"]), false);
  assert.equal(membershipAllowsBusiness(membership, "user-a", "business-a", ["admin"]), false);
  assert.equal(membershipAllowsBusiness({ ...membership, role: "staff" }, "user-a", "business-a", ["owner", "admin"]), false);
  assert.equal(membershipAllowsBusiness(null, "user-a", "business-a", ["owner"]), false);
  assert.equal(membershipAllowsBusiness(membership, "", "business-a", ["owner"]), false);
  assert.equal(membershipAllowsBusiness(membership, "user-a", "", ["owner"]), false);
});


test("cookie parser matches exact names and rejects duplicates or malformed values", async () => {
  const { readUniqueCookie } = await import("../account-security.js");
  assert.equal(readUniqueCookie("theme=dark; bn_admin=abc.def; other=x", "bn_admin"), "abc.def");
  assert.equal(readUniqueCookie("xbn_admin=wrong; bn_admin=right", "bn_admin"), "right");
  assert.equal(readUniqueCookie("bn_admin=first; bn_admin=second", "bn_admin"), null);
  assert.equal(readUniqueCookie("bn_admin=; theme=dark", "bn_admin"), null);
  assert.equal(readUniqueCookie("bn_admin=bad\r\nvalue", "bn_admin"), null);
  assert.equal(readUniqueCookie("bn_admin=value", "invalid name"), null);
  assert.equal(readUniqueCookie("x".repeat(8193), "bn_admin"), null);
});

test("same-origin guard requires exact origin equality", async () => {
  const { isSameOriginRequest } = await import("../account-security.js");
  assert.equal(isSameOriginRequest("https://example.com/admin", "https://example.com"), true);
  assert.equal(isSameOriginRequest("https://example.com/admin", "https://evil.example"), false);
  assert.equal(isSameOriginRequest("https://example.com/admin", "https://example.com.attacker.test"), false);
  assert.equal(isSameOriginRequest("https://example.com/admin", "null"), false);
  assert.equal(isSameOriginRequest("https://example.com/admin", "https://example.com/"), false);
  assert.equal(isSameOriginRequest("not a url", "https://example.com"), false);
  assert.equal(isSameOriginRequest("https://example.com/admin", null), false);
});


test("account email normalization trims and canonicalizes conventional addresses", async () => {
  const { normalizeAccountEmail } = await import("../account-security.js");
  assert.equal(normalizeAccountEmail("  REMSY.Team+Bot@Example.COM  "), "remsy.team+bot@example.com");
  assert.equal(normalizeAccountEmail("user_name-1@sub.example.org"), "user_name-1@sub.example.org");
});

test("account email normalization rejects malformed, ambiguous and unsupported addresses", async () => {
  const { normalizeAccountEmail } = await import("../account-security.js");
  for (const value of [
    null, 123, "", "   ", "missing-at.example.com", "@example.com",
    "user@", "user@@example.com", ".user@example.com", "user.@example.com",
    "user..name@example.com", "user name@example.com", "user@example",
    "user@example..com", "user@-example.com", "user@example-.com",
    "user@example.c", "user@例え.テスト", "a".repeat(65) + "@example.com",
    "user@" + "a".repeat(64) + ".com", "x".repeat(321) + "@example.com"
  ]) assert.equal(normalizeAccountEmail(value), null, String(value));
});

test("account password length policy can be checked before hashing", async () => {
  const { isAccountPasswordLengthValid } = await import("../account-security.js");
  assert.equal(isAccountPasswordLengthValid("A-strong-password-2026!"), true);
  assert.equal(isAccountPasswordLengthValid("x".repeat(12)), true);
  assert.equal(isAccountPasswordLengthValid("x".repeat(256)), true);
  assert.equal(isAccountPasswordLengthValid("short"), false);
  assert.equal(isAccountPasswordLengthValid("x".repeat(257)), false);
  assert.equal(isAccountPasswordLengthValid(null), false);
});


test("account session authenticator hashes the cookie and accepts only active verified records", async () => {
  const { authenticateAccountSession, createSessionToken, hashSessionToken } =
    await import("../account-security.js");
  const now = Date.parse("2026-12-19T12:00:00Z");
  const token = createSessionToken();
  const expectedHash = await hashSessionToken(token);
  let queriedHash = "";
  const record = {
    user_id: "user-123",
    created_at: now - 1000,
    expires_at: now + 60_000,
    revoked_at: null,
    user_status: "active",
    email_verified_at: now - 10_000
  };
  const db = {
    prepare(sql) {
      assert.match(sql, /account_sessions s JOIN users u/);
      assert.match(sql, /WHERE s\.token_hash = \?/);
      return { bind(value) {
        queriedHash = value;
        return { first: async () => record };
      }};
    }
  };
  const request = new Request("https://botnexa.test/account", {
    headers: { Cookie: "theme=dark; bn_account=" + token }
  });
  assert.deepEqual(await authenticateAccountSession(request, db, now), { userId: "user-123" });
  assert.equal(queriedHash, expectedHash);
  assert.notEqual(queriedHash, token);

  record.revoked_at = now;
  assert.equal(await authenticateAccountSession(request, db, now), null);
  record.revoked_at = null;
  record.user_status = "pending";
  assert.equal(await authenticateAccountSession(request, db, now), null);
  record.user_status = "active";
  record.email_verified_at = null;
  assert.equal(await authenticateAccountSession(request, db, now), null);
});

test("account session authenticator skips D1 for missing, malformed or duplicate cookies", async () => {
  const { authenticateAccountSession } = await import("../account-security.js");
  let queries = 0;
  const db = { prepare() { queries++; throw new Error("must not query"); } };
  assert.equal(await authenticateAccountSession(
    new Request("https://botnexa.test/account"), db
  ), null);
  assert.equal(await authenticateAccountSession(
    new Request("https://botnexa.test/account", { headers: { Cookie: "bn_account=bad" } }), db
  ), null);
  const token = "A".repeat(43);
  assert.equal(await authenticateAccountSession(
    new Request("https://botnexa.test/account", { headers: { Cookie: `bn_account=${token}; bn_account=${token}` } }), db
  ), null);
  assert.equal(queries, 0);
});


test("tenant authorization requires a verified session and exact permitted membership", async () => {
  const { authorizeAccountBusiness, createSessionToken, hashSessionToken } =
    await import("../account-security.js");
  const now = Date.parse("2026-12-19T12:00:00Z");
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const session = {
    user_id: "user-a", created_at: now - 1000, expires_at: now + 60_000,
    revoked_at: null, user_status: "active", email_verified_at: now - 10_000
  };
  let membership = { user_id: "user-a", business_id: "business-a", role: "owner" };
  const queries = [];
  const db = {
    prepare(sql) {
      queries.push(sql);
      return { bind(...values) {
        if (sql.includes("account_sessions")) {
          assert.equal(values[0], tokenHash);
          return { first: async () => session };
        }
        assert.match(sql, /WHERE user_id = \? AND business_id = \?/);
        assert.deepEqual(values, ["user-a", "business-a"]);
        return { first: async () => membership };
      }};
    }
  };
  const request = new Request("https://botnexa.test/dashboard", {
    headers: { Cookie: "bn_account=" + token }
  });
  assert.deepEqual(
    await authorizeAccountBusiness(request, db, "business-a", ["owner", "admin"], now),
    { userId: "user-a", businessId: "business-a", role: "owner" }
  );
  assert.equal(queries.length, 2);

  membership = { ...membership, user_id: "user-b" };
  assert.equal(await authorizeAccountBusiness(request, db, "business-a", ["owner"], now), null);
  membership = { ...membership, user_id: "user-a", business_id: "business-b" };
  assert.equal(await authorizeAccountBusiness(request, db, "business-a", ["owner"], now), null);
  membership = { ...membership, business_id: "business-a", role: "staff" };
  assert.equal(await authorizeAccountBusiness(request, db, "business-a", ["owner", "admin"], now), null);
  assert.equal(await authorizeAccountBusiness(request, db, "business-a", [], now), null);
  assert.equal(await authorizeAccountBusiness(request, db, "business-a", ["superuser"], now), null);
  assert.equal(await authorizeAccountBusiness(request, db, "x".repeat(81), ["owner"], now), null);
});


test("account logout revokes only the hashed current session token", async () => {
  const { revokeAccountSession, createSessionToken, hashSessionToken } =
    await import("../account-security.js");
  const token = createSessionToken();
  const expectedHash = await hashSessionToken(token);
  let boundValues;
  const db = {
    prepare(sql) {
      assert.match(sql, /^UPDATE account_sessions SET revoked_at = \?/);
      assert.match(sql, /WHERE token_hash = \? AND revoked_at IS NULL$/);
      return {
        bind(...values) {
          boundValues = values;
          return { run: async () => ({ meta: { changes: 1 } }) };
        }
      };
    }
  };
  const request = new Request("https://botnexa.test/logout", {
    headers: { Cookie: "bn_account=" + token }
  });
  const now = Date.parse("2026-12-19T12:00:00Z");
  assert.equal(await revokeAccountSession(request, db, now), true);
  assert.deepEqual(boundValues, [now, expectedHash]);
  assert.notEqual(boundValues[1], token);
});

test("account logout rejects missing, malformed and duplicate cookies without D1 access", async () => {
  const { revokeAccountSession } = await import("../account-security.js");
  let queries = 0;
  const db = { prepare() { queries++; throw new Error("must not query"); } };
  assert.equal(await revokeAccountSession(new Request("https://botnexa.test/logout"), db), false);
  const token = "A".repeat(43);
  assert.equal(await revokeAccountSession(new Request("https://botnexa.test/logout", {
    headers: { Cookie: "bn_account=bad" }
  }), db), false);
  assert.equal(await revokeAccountSession(new Request("https://botnexa.test/logout", {
    headers: { Cookie: `bn_account=${token}; bn_account=${token}` }
  }), db), false);
  assert.equal(await revokeAccountSession(new Request("https://botnexa.test/logout", {
    headers: { Cookie: "bn_account=" + token }
  }), db, 1.5), false);
  assert.equal(queries, 0);
});

test("account logout reports false when the session was already revoked", async () => {
  const { revokeAccountSession, createSessionToken } = await import("../account-security.js");
  const token = createSessionToken();
  const db = { prepare() { return { bind() {
    return { run: async () => ({ meta: { changes: 0 } }) };
  }}; }};
  assert.equal(await revokeAccountSession(new Request("https://botnexa.test/logout", {
    headers: { Cookie: "bn_account=" + token }
  }), db), false);
});


test("account credential verifier accepts only active verified users", async () => {
  const { hashPassword, verifyAccountCredentials } = await import("../account-security.js");
  const password = "Correct-Horse-Battery-42";
  const password_hash = await hashPassword(password);
  const db = { prepare(sql) {
    assert.match(sql, /WHERE email_normalized = \?/);
    return { bind(email) {
      assert.equal(email, "owner@example.com");
      return { first: async () => ({
        id: "owner-1", password_hash, status: "active",
        email_verified_at: Date.now() - 1000
      }) };
    }};
  }};
  assert.deepEqual(
    await verifyAccountCredentials(" Owner@Example.com ", password, db),
    { userId: "owner-1" }
  );
  assert.equal(await verifyAccountCredentials("owner@example.com", "Wrong-Password-123", db), null);
});

test("account credential verifier returns the same null result for unknown, pending, disabled and unverified accounts", async () => {
  const { hashPassword, verifyAccountCredentials } = await import("../account-security.js");
  const password_hash = await hashPassword("Correct-Horse-Battery-42");
  const records = new Map([
    ["pending@example.com", { id: "p", password_hash, status: "pending", email_verified_at: null }],
    ["disabled@example.com", { id: "d", password_hash, status: "disabled", email_verified_at: Date.now() }],
    ["unverified@example.com", { id: "u", password_hash, status: "active", email_verified_at: null }]
  ]);
  const db = { prepare() { return { bind(email) { return { first: async () => records.get(email) || null }; }}; }};
  for (const email of ["missing@example.com", "pending@example.com", "disabled@example.com", "unverified@example.com"]) {
    assert.equal(await verifyAccountCredentials(email, "Correct-Horse-Battery-42", db), null);
  }
});

test("account credential verifier rejects future-dated verification and invalid clocks", async () => {
  const { hashPassword, verifyAccountCredentials } = await import("../account-security.js");
  const password = "Correct-Horse-Battery-42";
  const password_hash = await hashPassword(password);
  const now = 1_800_000_000_000;
  const db = { prepare() {
    return { bind() { return { first: async () => ({
      id: "future-user", password_hash, status: "active",
      email_verified_at: now + 1
    }) }; } };
  }};
  assert.equal(await verifyAccountCredentials("owner@example.com", password, db, now), null);
  assert.equal(await verifyAccountCredentials("owner@example.com", password, db, -1), null);
  assert.equal(await verifyAccountCredentials("owner@example.com", password, db, now + 0.5), null);
});

test("account credential verifier rejects malformed inputs without querying D1", async () => {
  const { verifyAccountCredentials } = await import("../account-security.js");
  let queries = 0;
  const db = { prepare() { queries++; throw new Error("unexpected query"); } };
  assert.equal(await verifyAccountCredentials("not-an-email", "Correct-Horse-Battery-42", db), null);
  assert.equal(await verifyAccountCredentials("owner@example.com", "short", db), null);
  assert.equal(await verifyAccountCredentials("owner@example.com", "Correct-Horse-Battery-42", db, -1), null);
  assert.equal(queries, 0);
});


test("account session creator stores only a token hash for active verified users", async () => {
  const now = 1_800_000_000_000;
  let inserted;
  const db = { prepare(sql) {
    assert.match(sql, /INSERT INTO account_sessions/);
    assert.match(sql, /status = 'active'/);
    assert.match(sql, /email_verified_at IS NOT NULL/);
    return { bind(...values) {
      inserted = values;
      return { run: async () => ({ meta: { changes: 1 } }) };
    }};
  }};
  const session = await createAccountSession("user-1", db, now);
  assert.ok(session);
  assert.match(session.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(inserted[0], await hashSessionToken(session.token));
  assert.notEqual(inserted[0], session.token);
  assert.equal(inserted[1], "user-1");
  assert.equal(inserted[2], now);
  assert.equal(inserted[3], now + 8 * 60 * 60 * 1000);
  assert.match(session.cookie, /HttpOnly/);
  assert.match(session.cookie, /Secure/);
  assert.match(session.cookie, /SameSite=Strict/);
});

test("account session creator returns null when the user is not active and verified", async () => {
  const db = { prepare() { return { bind() { return { run: async () => ({ meta: { changes: 0 } }) }; }}; }};
  assert.equal(await createAccountSession("pending-user", db, 1_800_000_000_000), null);
});


test("account session creator requires email verification timestamp not in the future", async () => {
  const now = 1_800_000_000_000;
  let statement = "";
  let values;
  const db = { prepare(sql) {
    statement = sql;
    return { bind(...args) {
      values = args;
      return { run: async () => ({ meta: { changes: 0 } }) };
    }};
  }};
  const result = await createAccountSession("future-verified-user", db, now);
  assert.equal(result, null);
  assert.match(statement, /email_verified_at <= \?/);
  assert.equal(values.at(-1), now);
});

test("account session creator rejects invalid user, database and lifetime inputs", async () => {
  let queried = false;
  const db = { prepare() { queried = true; throw new Error("unexpected query"); } };
  assert.equal(await createAccountSession("", db), null);
  assert.equal(await createAccountSession("user-1", null), null);
  assert.equal(await createAccountSession("user-1", db, Date.now(), 604801), null);
  assert.equal(queried, false);
});


test("account login helper verifies credentials before creating a session", async () => {
  const { hashPassword, loginAccount, hashSessionToken } = await import("../account-security.js");
  const password = "Correct-Horse-Battery-42";
  const password_hash = await hashPassword(password);
  const now = 1_800_000_000_000;
  let insertValues;
  const db = { prepare(sql) {
    if (sql.includes("SELECT id, password_hash")) {
      return { bind(email) {
        assert.equal(email, "owner@example.com");
        return { first: async () => ({
          id: "owner-1", password_hash, status: "active", email_verified_at: now - 1000
        }) };
      }};
    }
    assert.match(sql, /INSERT INTO account_sessions/);
    return { bind(...values) {
      insertValues = values;
      return { run: async () => ({ meta: { changes: 1 } }) };
    }};
  }};
  const result = await loginAccount("Owner@example.com", password, db, now);
  assert.equal(result.userId, "owner-1");
  assert.equal(insertValues[0], await hashSessionToken(result.token));
  assert.notEqual(insertValues[0], result.token);
  assert.equal(result.expiresAt, now + 8 * 60 * 60 * 1000);
});

test("account login helper does not create a session for rejected credentials", async () => {
  const { loginAccount } = await import("../account-security.js");
  let sessionInsert = false;
  const db = { prepare(sql) {
    if (sql.includes("SELECT id, password_hash")) {
      return { bind() { return { first: async () => null }; }};
    }
    sessionInsert = true;
    throw new Error("session insert must not run");
  }};
  assert.equal(await loginAccount("unknown@example.com", "Correct-Horse-Battery-42", db), null);
  assert.equal(sessionInsert, false);
});


test("one-time token consumption hashes the token and atomically marks it used", async () => {
  const { createOneTimeToken, hashOneTimeToken, consumeOneTimeToken } = await import("../account-security.js");
  const token = createOneTimeToken();
  const tokenHash = await hashOneTimeToken(token);
  const now = 1_800_000_000_000;
  let bound;
  const db = { prepare(sql) {
    assert.match(sql, /^UPDATE account_tokens SET consumed_at = \?/);
    assert.match(sql, /RETURNING user_id, purpose/);
    return { bind(...values) {
      bound = values;
      return { first: async () => ({
        user_id: "user-1", purpose: "verify_email",
        created_at: now - 1000, expires_at: now + 3600000, consumed_at: now
      }) };
    }};
  }};
  assert.deepEqual(await consumeOneTimeToken(token, "verify_email", db, now), {
    userId: "user-1", purpose: "verify_email"
  });
  assert.equal(bound[0], now);
  assert.equal(bound[1], tokenHash);
  assert.notEqual(bound[1], token);
  assert.equal(bound[2], "verify_email");
});

test("one-time token consumption rejects invalid, wrong-purpose and already-used tokens", async () => {
  const { createOneTimeToken, consumeOneTimeToken } = await import("../account-security.js");
  const token = createOneTimeToken();
  const db = { prepare(sql) {
    assert.match(sql, /consumed_at IS NULL/);
    return { bind() { return { first: async () => null }; }};
  }};
  assert.equal(await consumeOneTimeToken(token, "password_reset", db, 1_800_000_000_000), null);
  assert.equal(await consumeOneTimeToken("bad-token", "verify_email", db), null);
  assert.equal(await consumeOneTimeToken(token, "unknown", db), null);
});

test("one-time token consumption rejects malformed returned records", async () => {
  const { createOneTimeToken, consumeOneTimeToken } = await import("../account-security.js");
  const token = createOneTimeToken();
  const now = 1_800_000_000_000;
  const db = { prepare() { return { bind() { return { first: async () => ({
    user_id: "user-1", purpose: "verify_email",
    created_at: now + 1000, expires_at: now + 2000, consumed_at: now
  }) }; }}; }};
  assert.equal(await consumeOneTimeToken(token, "verify_email", db, now), null);
});


test("one-time token issuer stores only a hash for an eligible pending account", async () => {
  const { issueOneTimeToken, hashOneTimeToken } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  let values;
  const db = { prepare(sql) {
    assert.match(sql, /^INSERT INTO account_tokens/);
    assert.match(sql, /status = 'pending' AND email_verified_at IS NULL/);
    return { bind(...args) {
      values = args;
      return { run: async () => ({ meta: { changes: 1 } }) };
    }};
  }};
  const issued = await issueOneTimeToken("user-pending", "verify_email", db, now);
  assert.ok(issued);
  assert.equal(issued.expiresAt, now + 24 * 60 * 60 * 1000);
  assert.equal(values[0], await hashOneTimeToken(issued.token));
  assert.notEqual(values[0], issued.token);
  assert.equal(values[1], "user-pending");
  assert.equal(values[2], "verify_email");
});

test("password reset token issuer requires an active verified account", async () => {
  const { issueOneTimeToken } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  let sqlText = "";
  let values;
  const db = { prepare(sql) {
    sqlText = sql;
    return { bind(...args) {
      values = args;
      return { run: async () => ({ meta: { changes: 1 } }) };
    }};
  }};
  const issued = await issueOneTimeToken("user-active", "password_reset", db, now);
  assert.ok(issued);
  assert.match(sqlText, /status = 'active' AND email_verified_at IS NOT NULL/);
  assert.equal(values[2], "password_reset");
  assert.equal(issued.expiresAt, now + 60 * 60 * 1000);
});

test("one-time token issuer returns null for ineligible users and invalid arguments", async () => {
  const { issueOneTimeToken } = await import("../account-security.js");
  let queried = false;
  const db = { prepare() {
    queried = true;
    return { bind() { return { run: async () => ({ meta: { changes: 0 } }) }; }};
  }};
  assert.equal(await issueOneTimeToken("disabled-user", "password_reset", db, 1_800_000_000_000), null);
  assert.equal(await issueOneTimeToken("", "verify_email", db), null);
  assert.equal(await issueOneTimeToken("user-1", "unknown", db), null);
  assert.equal(queried, true);
});


test("email verification activates the pending user and consumes the token transactionally", async () => {
  const { createOneTimeToken, hashOneTimeToken, verifyAccountEmail } = await import("../account-security.js");
  const token = createOneTimeToken();
  const tokenHash = await hashOneTimeToken(token);
  const now = 1_800_000_000_000;
  const statements = [];
  const db = {
    prepare(sql) {
      statements.push({ sql, values: [] });
      return { bind(...values) {
        statements[statements.length - 1].values = values;
        return statements[statements.length - 1];
      }};
    },
    async batch(items) {
      assert.equal(items.length, 2);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  assert.deepEqual(await verifyAccountEmail(token, db, now), { verified: true });
  assert.match(statements[0].sql, /UPDATE users SET status = 'active'/);
  assert.match(statements[0].sql, /purpose = 'verify_email' AND consumed_at IS NULL/);
  assert.equal(statements[0].values[2], tokenHash);
  assert.notEqual(statements[0].values[2], token);
  assert.match(statements[1].sql, /UPDATE account_tokens SET consumed_at/);
  // The token may be consumed only when the immediately preceding user update
  // activated exactly one pending account in this same D1 batch.
  assert.match(statements[1].sql, /changes\(\) = 1/);
});

test("email verification rejects invalid tokens and unsuccessful conditional updates", async () => {
  const { createOneTimeToken, verifyAccountEmail } = await import("../account-security.js");
  const token = createOneTimeToken();
  const db = {
    prepare(sql) { return { bind() { return { sql }; }}; },
    async batch() { return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }]; }
  };
  assert.equal(await verifyAccountEmail("invalid", db, 1_800_000_000_000), null);
  assert.equal(await verifyAccountEmail(token, db, 1_800_000_000_000), null);
});


test("password reset consumes a valid token and updates only its active verified account", async () => {
  const { createOneTimeToken, hashOneTimeToken, resetAccountPassword, verifyPassword } = await import("../account-security.js");
  const token = createOneTimeToken();
  const tokenHash = await hashOneTimeToken(token);
  const now = 1_800_000_000_000;
  const statements = [];
  const db = {
    prepare(sql) {
      statements.push({ sql, values: [] });
      return { bind(...values) {
        statements[statements.length - 1].values = values;
        return statements[statements.length - 1];
      }};
    },
    async batch(items) {
      assert.equal(items.length, 3);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 2 } }];
    }
  };
  assert.deepEqual(await resetAccountPassword(token, "a-secure-password-123", db, now), { passwordReset: true });
  assert.match(statements[0].sql, /purpose = 'password_reset' AND consumed_at IS NULL/);
  assert.equal(statements[0].values[1], tokenHash);
  assert.notEqual(statements[0].values[1], token);
  assert.match(statements[1].sql, /UPDATE users SET password_hash =/);
  assert.equal(statements[1].values[1], now);
  assert.match(statements[2].sql, /UPDATE account_sessions SET revoked_at/);
  assert.match(statements[2].sql, /revoked_at IS NULL/);
  assert.equal(statements[2].values[1], tokenHash);
  assert.ok(await verifyPassword("a-secure-password-123", statements[1].values[0]));
});

test("password reset rejects invalid passwords, tokens and unsuccessful updates", async () => {
  const { createOneTimeToken, resetAccountPassword } = await import("../account-security.js");
  const token = createOneTimeToken();
  let batches = 0;
  const db = {
    prepare(sql) { return { bind() { return { sql }; }}; },
    async batch() {
      batches++;
      return [{ meta: { changes: 1 } }, { meta: { changes: 0 } }];
    }
  };
  assert.equal(await resetAccountPassword(token, "short", db, 1_800_000_000_000), null);
  assert.equal(batches, 0);
  assert.equal(await resetAccountPassword("invalid", "a-secure-password-123", db, 1_800_000_000_000), null);
  assert.equal(batches, 0);
  assert.equal(await resetAccountPassword(token, "a-secure-password-123", db, 1_800_000_000_000), null);
  assert.equal(batches, 1);
});


test("account registration creates pending user, first business, owner membership and verification token in one batch", async () => {
  const { registerAccount, hashOneTimeToken, verifyPassword } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  const statements = [];
  let batchCount = 0;
  const db = {
    prepare(sql) {
      const item = { sql, values: [] };
      statements.push(item);
      return { bind(...values) { item.values = values; return item; } };
    },
    async batch(items) {
      batchCount++;
      assert.equal(items.length, 4);
      return items.map(() => ({ meta: { changes: 1 } }));
    }
  };
  const result = await registerAccount(" Owner@Example.com ", "a-secure-password-123", "My Workshop", db, now);
  assert.ok(result);
  assert.equal(batchCount, 1);
  assert.equal(result.businessName, "My Workshop");
  assert.equal(result.verificationExpiresAt, now + 24 * 60 * 60 * 1000);
  assert.equal(statements.length, 4);
  assert.match(statements[0].sql, /INSERT INTO users/);
  assert.equal(statements[0].values[1], "Owner@Example.com");
  assert.equal(statements[0].values[2], "owner@example.com");
  assert.equal(statements[0].values[4], now);
  assert.ok(await verifyPassword("a-secure-password-123", statements[0].values[3]));
  assert.match(statements[1].sql, /INSERT INTO businesses/);
  assert.equal(statements[1].values[1], "My Workshop");
  assert.match(statements[2].sql, /'owner'/);
  assert.equal(statements[2].values[1], result.userId);
  assert.equal(statements[2].values[2], result.businessId);
  assert.match(statements[3].sql, /'verify_email'/);
  assert.equal(statements[3].values[0], await hashOneTimeToken(result.verificationToken));
  assert.notEqual(statements[3].values[0], result.verificationToken);
});

test("account registration rejects invalid input and incomplete D1 batch results", async () => {
  const { registerAccount } = await import("../account-security.js");
  let batches = 0;
  const db = {
    prepare(sql) { return { bind() { return { sql }; } }; },
    async batch(items) {
      batches++;
      return items.map((_, index) => ({ meta: { changes: index === 2 ? 0 : 1 } }));
    }
  };
  assert.equal(await registerAccount("bad-email", "a-secure-password-123", "Workshop", db, 1_800_000_000_000), null);
  assert.equal(await registerAccount("owner@example.com", "short", "Workshop", db, 1_800_000_000_000), null);
  assert.equal(await registerAccount("owner@example.com", "a-secure-password-123", " ", db, 1_800_000_000_000), null);
  assert.equal(batches, 0);
  assert.equal(await registerAccount("owner@example.com", "a-secure-password-123", "Workshop", db, 1_800_000_000_000), null);
  assert.equal(batches, 1);
});


test("password reset token issuance stores only its hash and replaces older unused tokens", async () => {
  const { issuePasswordResetToken, hashOneTimeToken } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  const prepared = [];
  const db = {
    prepare(sql) {
      const item = { sql, values: [] };
      prepared.push(item);
      return { bind(...values) {
        item.values = values;
        if (/SELECT id, status, email_verified_at/.test(sql)) {
          assert.deepEqual(values, ["owner@example.com"]);
          return { first: async () => ({ id: "user-1", status: "active", email_verified_at: now - 1000 }) };
        }
        return item;
      }};
    },
    async batch(items) {
      assert.equal(items.length, 2);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  const result = await issuePasswordResetToken(" Owner@Example.com ", db, now);
  assert.ok(result);
  assert.equal(result.userId, "user-1");
  assert.equal(result.expiresAt, now + 60 * 60 * 1000);
  assert.match(prepared[1].sql, /INSERT INTO account_tokens/);
  assert.equal(prepared[1].values[3], "user-1");
  assert.equal(prepared[1].values[0], await hashOneTimeToken(result.token));
  assert.notEqual(prepared[1].values[0], result.token);
  assert.ok(prepared[1].sql.includes("SELECT ?, id, 'password_reset', ?, ? FROM users"));
  assert.ok(prepared[1].sql.includes("status = 'active' AND email_verified_at IS NOT NULL"));
  assert.ok(prepared[2].sql.includes("consumed_at = ? WHERE user_id = ? AND purpose = 'password_reset'"));
  assert.ok(prepared[2].sql.includes("AND EXISTS (SELECT 1 FROM account_tokens"));
});

test("password reset token issuance rejects unknown, pending, unverified and invalid requests", async () => {
  const { issuePasswordResetToken } = await import("../account-security.js");
  let batches = 0;
  let user = null;
  const db = {
    prepare(sql) {
      return { bind() {
        if (/SELECT id, status, email_verified_at/.test(sql)) return { first: async () => user };
        throw new Error("Unexpected write preparation");
      }};
    },
    async batch() { batches++; return [{ meta: { changes: 0 } }, { meta: { changes: 1 } }]; }
  };
  assert.equal(await issuePasswordResetToken("bad-email", db, 1_800_000_000_000), null);
  assert.equal(await issuePasswordResetToken("owner@example.com", db, 1_800_000_000_000), null);
  user = { id: "user-1", status: "pending", email_verified_at: null };
  assert.equal(await issuePasswordResetToken("owner@example.com", db, 1_800_000_000_000), null);
  user = { id: "user-1", status: "active", email_verified_at: 1_800_000_000_001 };
  assert.equal(await issuePasswordResetToken("owner@example.com", db, 1_800_000_000_000), null);
  assert.equal(batches, 0);
});


test("email verification resend replaces unused tokens and stores only the new token hash", async () => {
  const { issueEmailVerificationToken, hashOneTimeToken } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  const prepared = [];
  const db = {
    prepare(sql) {
      const item = { sql, values: [] };
      prepared.push(item);
      return { bind(...values) {
        item.values = values;
        if (/SELECT id, status, email_verified_at/.test(sql)) {
          assert.deepEqual(values, ["owner@example.com"]);
          return { first: async () => ({ id: "user-1", status: "pending", email_verified_at: null }) };
        }
        return item;
      }};
    },
    async batch(items) {
      assert.equal(items.length, 2);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  const result = await issueEmailVerificationToken(" Owner@Example.com ", db, now);
  assert.ok(result);
  assert.equal(result.userId, "user-1");
  assert.equal(result.expiresAt, now + 24 * 60 * 60 * 1000);
  assert.ok(prepared[1].sql.includes("SELECT ?, id, 'verify_email', ?, ? FROM users"));
  assert.ok(prepared[1].sql.includes("status = 'pending' AND email_verified_at IS NULL"));
  assert.equal(prepared[1].values[0], await hashOneTimeToken(result.token));
  assert.notEqual(prepared[1].values[0], result.token);
  assert.ok(prepared[2].sql.includes("purpose = 'verify_email' AND consumed_at IS NULL"));
  assert.ok(prepared[2].sql.includes("AND EXISTS (SELECT 1 FROM account_tokens"));
});

test("email verification resend succeeds when there are no older tokens to replace", async () => {
  const { issueEmailVerificationToken } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  const db = {
    prepare(sql) {
      return { bind() {
        if (/SELECT id, status, email_verified_at/.test(sql)) {
          return { first: async () => ({ id: "user-1", status: "pending", email_verified_at: null }) };
        }
        return {};
      }};
    },
    async batch() {
      // The new token is inserted; no older unused token needs invalidating.
      return [{ meta: { changes: 1 } }, { meta: { changes: 0 } }];
    }
  };
  const result = await issueEmailVerificationToken("owner@example.com", db, now);
  assert.ok(result);
  assert.equal(result.userId, "user-1");
  assert.equal(result.expiresAt, now + 24 * 60 * 60 * 1000);
});

test("email verification resend fails when the new token insert changes no row", async () => {
  const { issueEmailVerificationToken } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  const db = {
    prepare(sql) {
      return { bind() {
        if (/SELECT id, status, email_verified_at/.test(sql)) {
          return { first: async () => ({ id: "user-1", status: "pending", email_verified_at: null }) };
        }
        return {};
      }};
    },
    async batch() {
      // Cleanup activity cannot substitute for a successful token insert.
      return [{ meta: { changes: 0 } }, { meta: { changes: 1 } }];
    }
  };
  assert.equal(await issueEmailVerificationToken("owner@example.com", db, now), null);
});

test("email verification resend refuses unknown, active, verified and invalid accounts", async () => {
  const { issueEmailVerificationToken } = await import("../account-security.js");
  let user = null;
  let batches = 0;
  const db = {
    prepare(sql) {
      return { bind() {
        if (/SELECT id, status, email_verified_at/.test(sql)) return { first: async () => user };
        throw new Error("Unexpected write preparation");
      }};
    },
    async batch() { batches++; return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }]; }
  };
  const now = 1_800_000_000_000;
  assert.equal(await issueEmailVerificationToken("bad-email", db, now), null);
  assert.equal(await issueEmailVerificationToken("owner@example.com", db, now), null);
  user = { id: "user-1", status: "active", email_verified_at: now - 1 };
  assert.equal(await issueEmailVerificationToken("owner@example.com", db, now), null);
  user = { id: "user-1", status: "pending", email_verified_at: now - 1 };
  assert.equal(await issueEmailVerificationToken("owner@example.com", db, now), null);
  assert.equal(batches, 0);
});


test("application account rate limiter hashes subjects and atomically caps attempts", async () => {
  const { consumeAccountRateLimit } = await import("../account-security.js");
  const now = 1_800_000_000_123;
  let bound;
  let sql = "";
  const db = { prepare(statement) {
    sql = statement;
    return { bind(...values) {
      bound = values;
      return { first: async () => ({ attempt_count: 2, window_end: 1_800_000_060_000 }) };
    }};
  }};
  const result = await consumeAccountRateLimit(db, "login", "Owner@Example.com", "test-rate-limit-secret-0123456789abcdef", now, 60_000, 5);
  assert.deepEqual(result, {
    allowed: true,
    remaining: 3,
    resetAt: 1_800_000_060_000
  });
  assert.match(sql, /ON CONFLICT\(scope, subject_hash, window_start\) DO UPDATE/);
  assert.match(sql, /WHERE account_rate_limits\.attempt_count < \?/);
  assert.match(sql, /RETURNING attempt_count, window_end/);
  assert.equal(bound[0], "login");
  assert.match(bound[1], /^[0-9a-f]{64}$/);
  assert.notEqual(bound[1], "owner@example.com");
  assert.equal(bound[1].length, 64);
  assert.equal(bound[2], 1_800_000_060_000 - 60_000);
  assert.equal(bound[4], now);
  assert.equal(bound[5], 5);
});

test("application account rate limiter denies exhausted buckets and validates input", async () => {
  const { consumeAccountRateLimit } = await import("../account-security.js");
  let calls = 0;
  const db = { prepare() {
    calls++;
    return { bind() { return { first: async () => null }; }};
  }};
  const now = 1_800_000_000_000;
  assert.deepEqual(
    await consumeAccountRateLimit(db, "password_reset", "user@example.com", "test-rate-limit-secret-0123456789abcdef", now, 60_000, 3),
    { allowed: false, remaining: 0, resetAt: now + 60_000 }
  );
  assert.equal(await consumeAccountRateLimit(db, "unknown", "x", "test-rate-limit-secret-0123456789abcdef", now), null);
  assert.equal(await consumeAccountRateLimit(db, "login", "", "test-rate-limit-secret-0123456789abcdef", now), null);
  assert.equal(await consumeAccountRateLimit(db, "login", "x", "test-rate-limit-secret-0123456789abcdef", now, 500, 5), null);
  assert.equal(await consumeAccountRateLimit(db, "login", "x", "test-rate-limit-secret-0123456789abcdef", now, 60_000, 0), null);
  assert.equal(await consumeAccountRateLimit(db, "login", "x", "short", now), null);
  assert.equal(calls, 1);
});



test("fail-closed account rate-limit wrapper denies invalid input and D1 errors", async () => {
  const { checkAccountRateLimit } = await import("../account-security.js");
  const secret = "test-rate-limit-secret-0123456789abcdef";
  const dbError = { prepare() { throw new Error("database unavailable"); } };

  assert.deepEqual(
    await checkAccountRateLimit(dbError, "login", "owner@example.com", secret),
    { allowed: false, remaining: 0, resetAt: null }
  );
  assert.deepEqual(
    await checkAccountRateLimit({}, "login", "owner@example.com", secret),
    { allowed: false, remaining: 0, resetAt: null }
  );

  const exhaustedDb = { prepare() {
    return { bind() { return { first: async () => null }; } };
  }};
  const denied = await checkAccountRateLimit(
    exhaustedDb, "login", "owner@example.com", secret, 1_800_000_000_000, 60_000, 5
  );
  assert.equal(denied.allowed, false);
  assert.equal(denied.remaining, 0);
  assert.equal(denied.resetAt, 1_800_000_060_000);

  const allowedDb = { prepare() {
    return { bind() { return { first: async () => ({
      attempt_count: 1, window_end: 1_800_000_060_000
    }) }; } };
  }};
  assert.deepEqual(
    await checkAccountRateLimit(
      allowedDb, "login", "owner@example.com", secret, 1_800_000_000_000, 60_000, 5
    ),
    { allowed: true, remaining: 4, resetAt: 1_800_000_060_000 }
  );
});


test("account rate limiter rejects malformed D1 result rows", async () => {
  const { consumeAccountRateLimit, checkAccountRateLimit } =
    await import("../account-security.js");
  const secret = "test-rate-limit-secret-0123456789abcdef";
  const now = 1_800_000_000_000;
  for (const row of [
    { attempt_count: "1", window_end: now + 60_000 },
    { attempt_count: 0, window_end: now + 60_000 },
    { attempt_count: 6, window_end: now + 60_000 },
    { attempt_count: 1, window_end: "1800000060000" },
    { attempt_count: 1, window_end: now + 120_000 }
  ]) {
    const db = { prepare() {
      return { bind() { return { first: async () => row }; } };
    }};
    assert.equal(
      await consumeAccountRateLimit(db, "login", "owner@example.com", secret, now, 60_000, 5),
      null
    );
    assert.deepEqual(
      await checkAccountRateLimit(db, "login", "owner@example.com", secret, now, 60_000, 5),
      { allowed: false, remaining: 0, resetAt: null }
    );
  }
});

test("expired account rate-limit cleanup deletes only a bounded expired batch", async () => {
  const { pruneExpiredAccountRateLimits } = await import("../account-security.js");
  let statement = "";
  let values;
  const db = { prepare(sql) {
    statement = sql;
    return { bind(...args) {
      values = args;
      return { run: async () => ({ meta: { changes: 12 } }) };
    }};
  }};
  assert.equal(await pruneExpiredAccountRateLimits(db, 1_800_000_000_000, 100), 12);
  assert.match(statement, /window_end <= \?/);
  assert.match(statement, /ORDER BY window_end ASC LIMIT \?/);
  assert.deepEqual(values, [1_800_000_000_000, 100]);
  assert.equal(await pruneExpiredAccountRateLimits(db, -1, 100), null);
  assert.equal(await pruneExpiredAccountRateLimits(db, 1_800_000_000_000, 0), null);
  assert.equal(await pruneExpiredAccountRateLimits(db, 1_800_000_000_000, 1001), null);
});


test("trusted client IP reads only Cloudflare header and rejects forwarded fallbacks", async () => {
  const { getTrustedClientIp } = await import("../account-security.js");
  const request = headers => ({ headers: { get: name => headers[name] ?? null } });
  assert.equal(getTrustedClientIp(request({
    "CF-Connecting-IP": " 2001:DB8::1 "
  })), "2001:db8::1");
  assert.equal(getTrustedClientIp(request({
    "CF-Connecting-IP": "198.51.100.8"
  })), "198.51.100.8");
  assert.equal(getTrustedClientIp(request({
    "CF-Connecting-IP": "::FFFF:192.0.2.128"
  })), "::ffff:192.0.2.128");
  assert.equal(getTrustedClientIp(request({
    "X-Forwarded-For": "198.51.100.8"
  })), null);
  assert.equal(getTrustedClientIp(request({
    "CF-Connecting-IP": "198.51.100.8, 203.0.113.5",
    "X-Forwarded-For": "198.51.100.8"
  })), null);
  for (const invalid of [
    " ", "not-an-ip", "198.51.100.999", "198.051.100.8",
    "2001:db8:::1", "2001:db8::1\\nspoof", "bad\\\\ip", "198.51.100.8,",
    "x".repeat(46)
  ]) {
    assert.equal(getTrustedClientIp(request({ "CF-Connecting-IP": invalid })), null, invalid);
  }
  assert.equal(getTrustedClientIp(null), null);
});

test("rate-limit HMAC pseudonyms are stable for normalized subjects and secret-specific", async () => {
  const { consumeAccountRateLimit } = await import("../account-security.js");
  const hashes = [];
  const db = { prepare() {
    return { bind(...values) {
      hashes.push(values[1]);
      return { first: async () => ({ attempt_count: 1, window_end: 1_800_000_060_000 }) };
    }};
  }};
  await consumeAccountRateLimit(db, "login", "Owner@Example.com", "test-rate-limit-secret-0123456789abcdef", 1_800_000_000_000);
  await consumeAccountRateLimit(db, "login", " owner@example.COM ", "test-rate-limit-secret-0123456789abcdef", 1_800_000_000_000);
  await consumeAccountRateLimit(db, "login", "owner@example.com", "different-rate-limit-secret-0123456789", 1_800_000_000_000);
  assert.equal(hashes[0], hashes[1]);
  assert.notEqual(hashes[0], hashes[2]);
});


test("combined account rate limit atomically consumes email and trusted-IP buckets", async () => {
  const { checkAccountRateLimitSubjects } = await import("../account-security.js");
  const secret = "test-rate-limit-secret-0123456789abcdef";
  const now = 1_800_000_000_000;
  let sqlSeen = "";
  let bindings = [];
  const db = { prepare(sql) {
    sqlSeen = sql;
    return { bind(...values) {
      bindings = values;
      return { all: async () => ({ results: [
        { scope: "login", subject_hash: values[1], attempt_count: 1, window_end: now + 60_000 },
        { scope: "login", subject_hash: values[6], attempt_count: 2, window_end: now + 60_000 }
      ] }) };
    }};
  }};
  const allowed = await checkAccountRateLimitSubjects(
    db, "login", ["owner@example.com", "198.51.100.8"], secret, now, 60_000, 5
  );
  assert.deepEqual(allowed, {
    allowed: true, remaining: 3, resetAt: now + 60_000
  });
  assert.match(sqlSeen, /WITH incoming/);
  assert.match(sqlSeen, /NOT EXISTS/);
  assert.match(sqlSeen, /RETURNING scope, subject_hash, attempt_count, window_end/);
  assert.equal(bindings.length, 12);
  assert.notEqual(bindings[1], bindings[6]);
  assert.ok([bindings[1], bindings[6]].every(value => /^[a-f0-9]{64}$/.test(value)));
});

test("combined account rate limit makes no partial increment when any bucket is blocked", async () => {
  const { checkAccountRateLimitSubjects } = await import("../account-security.js");
  const secret = "test-rate-limit-secret-0123456789abcdef";
  const now = 1_800_000_000_000;
  let calls = 0;
  const blockedDb = { prepare(sql) {
    calls++;
    assert.match(sql, /NOT EXISTS/);
    return { bind() { return { all: async () => ({ results: [] }) }; }};
  }};
  const blocked = await checkAccountRateLimitSubjects(
    blockedDb, "register", ["owner@example.com", "198.51.100.8"], secret, now, 60_000, 1
  );
  assert.deepEqual(blocked, {
    allowed: false, remaining: 0, resetAt: now + 60_000
  });
  assert.equal(calls, 1);

  const unavailable = await checkAccountRateLimitSubjects(
    { prepare() { throw new Error("D1 unavailable"); } },
    "login", ["owner@example.com", "198.51.100.8"], secret, now
  );
  assert.deepEqual(unavailable, { allowed: false, remaining: 0, resetAt: null });
});

test("combined account rate limit rejects incomplete or duplicate subjects before D1 access", async () => {
  const { checkAccountRateLimitSubjects } = await import("../account-security.js");
  let calls = 0;
  const db = { prepare() { calls++; throw new Error("must not query"); } };
  const secret = "test-rate-limit-secret-0123456789abcdef";
  assert.deepEqual(
    await checkAccountRateLimitSubjects(db, "login", ["owner@example.com"], secret),
    { allowed: false, remaining: 0, resetAt: null }
  );
  assert.deepEqual(
    await checkAccountRateLimitSubjects(db, "login", ["owner@example.com", ""], secret),
    { allowed: false, remaining: 0, resetAt: null }
  );
  assert.deepEqual(
    await checkAccountRateLimitSubjects(db, "login", ["Owner@example.com", " owner@EXAMPLE.com "], secret),
    { allowed: false, remaining: 0, resetAt: null }
  );
  assert.equal(calls, 0);
});

test("account rate-limit subject builder requires normalized email and trusted Cloudflare IP", async () => {
  const { buildAccountRateLimitSubjects } = await import("../account-security.js");
  const request = headers => ({ headers: { get: name => headers[name] ?? null } });
  assert.deepEqual(
    buildAccountRateLimitSubjects(request({ "CF-Connecting-IP": " 198.51.100.8 " }), " Owner@Example.com "),
    ["owner@example.com", "198.51.100.8"]
  );
  assert.equal(
    buildAccountRateLimitSubjects(request({ "X-Forwarded-For": "198.51.100.8" }), "owner@example.com"),
    null
  );
  assert.equal(
    buildAccountRateLimitSubjects(request({ "CF-Connecting-IP": "198.51.100.8" }), "invalid-email"),
    null
  );
  assert.equal(
    buildAccountRateLimitSubjects(request({ "CF-Connecting-IP": "not-an-ip" }), "owner@example.com"),
    null
  );
});

test("route-ready account limiter requires secret, normalized email and trusted IP", async () => {
  const { checkAccountRequestRateLimit } = await import("../account-security.js");
  const secret = "test-rate-limit-secret-0123456789abcdef";
  const now = 1_800_000_000_000;
  const request = headers => ({ headers: { get: name => headers[name] ?? null } });
  let calls = 0;
  const db = { prepare() {
    calls++;
    return { bind(...values) { return { all: async () => ({ results: [
      { scope: "login", subject_hash: values[1], attempt_count: 1, window_end: now + 60_000 },
      { scope: "login", subject_hash: values[6], attempt_count: 1, window_end: now + 60_000 }
    ] }) }; } };
  }};
  const allowed = await checkAccountRequestRateLimit(
    request({ "CF-Connecting-IP": "198.51.100.8" }),
    "Owner@Example.com", db, "login", secret, now, 60_000, 5
  );
  assert.deepEqual(allowed, {
    allowed: true, remaining: 4, resetAt: now + 60_000
  });
  assert.equal(calls, 1);
  assert.deepEqual(
    await checkAccountRequestRateLimit(
      request({ "CF-Connecting-IP": "198.51.100.8" }),
      "owner@example.com", db, "login", "", now
    ),
    { allowed: false, remaining: 0, resetAt: null }
  );
  assert.deepEqual(
    await checkAccountRequestRateLimit(
      request({ "X-Forwarded-For": "198.51.100.8" }),
      "owner@example.com", db, "login", secret, now
    ),
    { allowed: false, remaining: 0, resetAt: null }
  );
  assert.equal(calls, 1);
});


test("verification and password-reset token issuance fail closed on D1 errors", async () => {
  const {
    issueEmailVerificationToken,
    issuePasswordResetToken
  } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  const pendingUser = { id: "user-pending", status: "pending", email_verified_at: null };
  const activeUser = { id: "user-active", status: "active", email_verified_at: now - 1000 };

  const readFailureDb = { prepare() { throw new Error("D1 read unavailable"); } };
  assert.equal(await issueEmailVerificationToken("pending@example.com", readFailureDb, now), null);
  assert.equal(await issuePasswordResetToken("active@example.com", readFailureDb, now), null);

  for (const user of [pendingUser, activeUser]) {
    const batchFailureDb = {
      prepare(sql) {
        if (/SELECT id, status, email_verified_at/.test(sql)) {
          return { bind() { return { first: async () => user }; } };
        }
        return { bind() { return {}; } };
      },
      async batch() { throw new Error("D1 batch unavailable"); }
    };
    if (user.status === "pending") {
      assert.equal(await issueEmailVerificationToken("pending@example.com", batchFailureDb, now), null);
    } else {
      assert.equal(await issuePasswordResetToken("active@example.com", batchFailureDb, now), null);
    }
  }
});


test("email verification and password reset fail closed when transactional D1 batches fail", async () => {
  const { verifyAccountEmail, resetAccountPassword } = await import("../account-security.js");
  const failingDb = {
    prepare() { return { bind() { return {}; } }; },
    async batch() { throw new Error("D1 transaction unavailable"); }
  };
  const now = 1_800_000_000_000;
  assert.equal(await verifyAccountEmail("verification-token-example", failingDb, now), null);
  assert.equal(await resetAccountPassword(
    "password-reset-token-example", "A-valid-long-password-123!", failingDb, now
  ), null);
});


test("one-time token consume and issue fail closed on D1 errors", async () => {
  const { consumeOneTimeToken, issueOneTimeToken } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  const readFailureDb = {
    prepare() {
      return {
        bind() { return this; },
        async first() { throw new Error("D1 read failed"); },
        async run() { throw new Error("D1 write failed"); }
      };
    }
  };
  assert.equal(await consumeOneTimeToken(
    "one-time-token-example", "verify_email", readFailureDb, now
  ), null);
  assert.equal(await issueOneTimeToken(
    "user-1", "verify_email", readFailureDb, now
  ), null);
});

test("one-time token consumption atomically checks hash, purpose, expiry and unused state", async () => {
  const { consumeOneTimeToken, createOneTimeToken, hashOneTimeToken } =
    await import("../account-security.js");
  const now = 1_800_000_000_000;
  const token = createOneTimeToken();
  const tokenHash = await hashOneTimeToken(token);
  let sql = "";
  let values = [];
  const db = {
    prepare(statement) {
      sql = statement;
      return {
        bind(...bound) {
          values = bound;
          return {
            first: async () => ({
              user_id: "user-verified",
              purpose: "verify_email",
              created_at: now - 60_000,
              expires_at: now + 60_000,
              consumed_at: now
            })
          };
        }
      };
    }
  };

  assert.deepEqual(
    await consumeOneTimeToken(token, "verify_email", db, now),
    { userId: "user-verified", purpose: "verify_email" }
  );
  assert.match(sql, /^UPDATE account_tokens SET consumed_at = \?/);
  assert.match(sql, /token_hash = \?/);
  assert.match(sql, /purpose = \?/);
  assert.match(sql, /consumed_at IS NULL/);
  assert.match(sql, /created_at <= \?/);
  assert.match(sql, /expires_at > \?/);
  assert.match(sql, /RETURNING user_id, purpose, created_at, expires_at, consumed_at/);
  assert.deepEqual(values, [now, tokenHash, "verify_email", now, now, 86_400_000]);
  assert.ok(!values.includes(token));
});

test("one-time token consumption rejects wrong purpose, malformed token and non-successful atomic updates", async () => {
  const { consumeOneTimeToken, createOneTimeToken } = await import("../account-security.js");
  const now = 1_800_000_000_000;
  let queries = 0;
  const wrongPurposeDb = {
    prepare() {
      queries++;
      return { bind() {
        return { first: async () => ({
          user_id: "user-reset",
          purpose: "password_reset",
          created_at: now - 1_000,
          expires_at: now + 1_000,
          consumed_at: now
        }) };
      }};
    }
  };
  const token = createOneTimeToken();
  assert.equal(await consumeOneTimeToken(token, "verify_email", wrongPurposeDb, now), null);
  assert.equal(queries, 1);
  assert.equal(await consumeOneTimeToken("malformed", "verify_email", wrongPurposeDb, now), null);
  assert.equal(queries, 1);

  const noUpdateDb = {
    prepare() {
      return { bind() { return { first: async () => null }; } };
    }
  };
  assert.equal(await consumeOneTimeToken(token, "verify_email", noUpdateDb, now), null);
});
