import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const workerPath = new URL("../worker.js", import.meta.url);
const accountSecurityUrl = new URL("../account-security.js", import.meta.url).href;
const source = (await readFile(workerPath, "utf8")).replace(
  'from "./account-security.js"',
  `from "${accountSecurityUrl}"`
);
const workerModule = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const worker = workerModule.default;

const env = {
  ADMIN_USERNAME: "test-admin",
  ADMIN_PASSWORD: "a-long-test-only-secret",
  BOTNEXA_DB: {
    prepare() {
      return { first: async () => null };
    }
  }
};

async function loginCookie(password = env.ADMIN_PASSWORD) {
  const response = await worker.fetch(new Request("https://botnexa.test/admin/login", {
    method: "POST",
    headers: {
      Origin: "https://botnexa.test",
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({ username: env.ADMIN_USERNAME, password })
  }), env);
  assert.equal(response.status, 302);
  const setCookie = response.headers.get("Set-Cookie");
  assert.ok(setCookie, "login should issue a session cookie");
  return setCookie.split(";")[0];
}

async function profileRequest(cookie) {
  return worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
    headers: { Cookie: cookie }
  }), env);
}

test("existing DB D1 binding is accepted as the BotNexa database", async () => {
  const db = {
    prepare(query) {
      assert.equal(query, "SELECT 1");
      return { first: async () => ({ 1: 1 }) };
    }
  };
  const response = await worker.fetch(
    new Request("https://botnexa.test/api/health"),
    { ...env, BOTNEXA_DB: undefined, DB: db }
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "online", database: "connected" });
});

test("duplicate login form fields are rejected", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/admin/login", {
    method: "POST",
    headers: {
      Origin: "https://botnexa.test",
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams([
      ["username", env.ADMIN_USERNAME],
      ["username", env.ADMIN_USERNAME],
      ["password", env.ADMIN_PASSWORD]
    ])
  }), env);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Login request was not accepted/);
});

test("cross-origin logout is rejected", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/admin/logout", {
    method: "POST",
    headers: { Origin: "https://attacker.example" }
  }), env);
  assert.equal(response.status, 403);
});

test("same-origin logout clears the admin cookie", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/admin/logout", {
    method: "POST",
    headers: { Origin: "https://botnexa.test" }
  }), env);
  assert.equal(response.status, 302);
  assert.match(response.headers.get("Set-Cookie") || "", /Max-Age=0/);
});

test("valid admin login issues a session accepted by protected profile API", async () => {
  const cookie = await loginCookie();
  const response = await profileRequest(cookie);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
  assert.deepEqual(await response.json(), { business: null, profile: null });
});


test("duplicate admin cookies are rejected", async () => {
  const cookie = await loginCookie();
  const response = await profileRequest(cookie + "; " + cookie);
  assert.equal(response.status, 401);
});

test("cross-origin profile writes are rejected", async () => {
  const cookie = await loginCookie();
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test.attacker.example",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ name: "Attacker business" })
  }), env);
  assert.equal(response.status, 403);
});

test("tampered session signature is rejected", async () => {
  const cookie = await loginCookie();
  const separator = cookie.indexOf("=");
  const name = cookie.slice(0, separator);
  const value = cookie.slice(separator + 1);
  const [payload, signature] = value.split(".");
  const changed = (signature[0] === "A" ? "B" : "A") + signature.slice(1);
  const response = await profileRequest(name + "=" + payload + "." + changed);
  assert.equal(response.status, 401);
});

test("expired but correctly signed session is rejected", async () => {
  const payload = btoa(JSON.stringify({
    user: env.ADMIN_USERNAME,
    exp: Date.now() - 1000
  }));
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env.ADMIN_PASSWORD),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signatureBytes = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(payload)
  ));
  const signature = Buffer.from(signatureBytes).toString("base64url");
  const response = await profileRequest("bn_admin=" + payload + "." + signature);
  assert.equal(response.status, 401);
});


test("account logout rejects cross-origin requests without clearing the cookie", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/account/logout", {
    method: "POST",
    headers: { Origin: "https://attacker.example", Cookie: "bn_account=" + "A".repeat(43) }
  }), env);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Set-Cookie"), null);
});

test("account logout preserves the browser cookie when D1 is unavailable", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/account/logout", {
    method: "POST",
    headers: { Origin: "https://botnexa.test", Cookie: "bn_account=" + "A".repeat(43) }
  }), { ...env, BOTNEXA_DB: null });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("account logout route requires POST", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/account/logout", {
    method: "GET"
  }), env);
  assert.equal(response.status, 405);
});


test("account logout revokes the D1 session and clears the browser cookie", async () => {
  let sql = "";
  let values = [];
  const db = {
    prepare(statement) {
      sql = statement;
      return { bind(...bound) {
        values = bound;
        return { run: async () => ({ meta: { changes: 1 } }) };
      }};
    }
  };
  const token = Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  const response = await worker.fetch(new Request("https://botnexa.test/account/logout", {
    method: "POST",
    headers: {
      Origin: "https://botnexa.test",
      Cookie: "bn_account=" + token
    }
  }), { ...env, BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
  assert.match(sql, /UPDATE account_sessions SET revoked_at = \?/);
  assert.match(sql, /WHERE token_hash = \? AND revoked_at IS NULL/);
  assert.equal(values.length, 2);
  assert.notEqual(values[1], token);
  assert.match(response.headers.get("Set-Cookie") || "", /bn_account=;/);
});


test("account identity endpoint rejects missing and duplicate session cookies", async () => {
  const missing = await worker.fetch(new Request("https://botnexa.test/account/me"), env);
  assert.equal(missing.status, 401);
  const duplicate = await worker.fetch(new Request("https://botnexa.test/account/me", {
    headers: { Cookie: "bn_account=" + "A".repeat(43) + "; bn_account=" + "B".repeat(43) }
  }), env);
  assert.equal(duplicate.status, 401);
});

test("account identity endpoint returns only the authenticated user ID", async () => {
  const { createSessionToken, hashSessionToken } = await import("../account-security.js");
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  const db = {
    prepare(sql) {
      assert.match(sql, /FROM account_sessions s JOIN users u/);
      return { bind(value) {
        assert.equal(value, tokenHash);
        return { first: async () => ({
          user_id: "user-123",
          created_at: now - 1000,
          expires_at: now + 3600000,
          revoked_at: null,
          user_status: "active",
          email_verified_at: now - 2000
        }) };
      }};
    }
  };
  const response = await worker.fetch(new Request("https://botnexa.test/account/me", {
    headers: { Cookie: "bn_account=" + token }
  }), { ...env, BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: true, userId: "user-123" });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("account identity endpoint returns a safe error when D1 is unavailable", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/account/me"), {
    ...env, BOTNEXA_DB: null
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Account service is temporarily unavailable." });
});

test("account identity endpoint requires GET", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/account/me", {
    method: "POST"
  }), env);
  assert.equal(response.status, 405);
});


test("account business list requires an authenticated session", async () => {
  const db = { prepare(sql) {
    assert.match(sql, /FROM account_sessions s JOIN users u/);
    return { bind() { return { first: async () => null }; }};
  }};
  const response = await worker.fetch(new Request("https://botnexa.test/account/businesses"), {
    ...env, BOTNEXA_DB: db
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Authentication required." });
});

test("account business list returns only memberships of the signed-in user", async () => {
  const { createSessionToken, hashSessionToken } = await import("../account-security.js");
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  const calls = [];
  const db = { prepare(sql) {
    calls.push(sql);
    return { bind(value) {
      if (calls.length === 1) {
        assert.equal(value, tokenHash);
        return { first: async () => ({
          user_id: "user-123", created_at: now - 1000, expires_at: now + 3600000,
          revoked_at: null, user_status: "active", email_verified_at: now - 2000
        }) };
      }
      assert.equal(value, "user-123");
      return { all: async () => ({ results: [
        { id: "biz-1", name: "North Shop", role: "owner" },
        { id: "biz-2", name: "South Shop", role: "staff" }
      ] }) };
    }};
  }};
  const response = await worker.fetch(new Request("https://botnexa.test/account/businesses", {
    headers: { Cookie: "bn_account=" + token }
  }), { ...env, BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { businesses: [
    { id: "biz-1", name: "North Shop", role: "owner" },
    { id: "biz-2", name: "South Shop", role: "staff" }
  ] });
  assert.match(calls[1], /WHERE m\.user_id = \? AND b\.status = 'active'/);
  assert.match(calls[1], /LIMIT 50/);
});

test("account business list safely handles database errors and restricts methods", async () => {
  const unavailable = await worker.fetch(new Request("https://botnexa.test/account/businesses"), {
    ...env, BOTNEXA_DB: null
  });
  assert.equal(unavailable.status, 503);
  const method = await worker.fetch(new Request("https://botnexa.test/account/businesses", {
    method: "POST"
  }), env);
  assert.equal(method.status, 405);
});


test("account business profile denies users without exact business membership", async () => {
  const { createSessionToken, hashSessionToken } = await import("../account-security.js");
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  const db = { prepare(sql) {
    if (/FROM account_sessions s JOIN users u/.test(sql)) {
      return { bind(value) {
        assert.equal(value, tokenHash);
        return { first: async () => ({
          user_id: "user-123", created_at: now - 1000, expires_at: now + 3600000,
          revoked_at: null, user_status: "active", email_verified_at: now - 2000
        }) };
      }};
    }
    assert.match(sql, /FROM business_memberships/);
    return { bind(userId, businessId) {
      assert.equal(userId, "user-123");
      assert.equal(businessId, "biz-other");
      return { first: async () => null };
    }};
  }};
  const response = await worker.fetch(new Request("https://botnexa.test/account/businesses/biz-other/profile", {
    headers: { Cookie: "bn_account=" + token }
  }), { ...env, BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
});

test("account business profile permits a member to read only their linked business", async () => {
  const { createSessionToken, hashSessionToken } = await import("../account-security.js");
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  let count = 0;
  const db = { prepare(sql) {
    count++;
    return { bind(...values) {
      if (count === 1) {
        assert.equal(values[0], tokenHash);
        return { first: async () => ({
          user_id: "user-123", created_at: now - 1000, expires_at: now + 3600000,
          revoked_at: null, user_status: "active", email_verified_at: now - 2000
        }) };
      }
      if (count === 2) {
        assert.deepEqual(values, ["user-123", "biz-1"]);
        return { first: async () => ({ user_id: "user-123", business_id: "biz-1", role: "staff" }) };
      }
      if (count === 3) {
        assert.deepEqual(values, ["biz-1"]);
        return { first: async () => ({ id: "biz-1", name: "Workshop" }) };
      }
      assert.deepEqual(values, ["biz-1"]);
      return { first: async () => ({ description: "Repairs", services: "UPS" }) };
    }};
  }};
  const response = await worker.fetch(new Request("https://botnexa.test/account/businesses/biz-1/profile", {
    headers: { Cookie: "bn_account=" + token }
  }), { ...env, BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    business: { id: "biz-1", name: "Workshop" },
    profile: { description: "Repairs", services: "UPS" },
    role: "staff"
  });
});

test("account business profile write requires same origin and owner or admin role", async () => {
  const { createSessionToken, hashSessionToken } = await import("../account-security.js");
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  let membershipRole = "staff";
  const db = { prepare(sql) {
    if (/FROM account_sessions s JOIN users u/.test(sql)) {
      return { bind() { return { first: async () => ({
        user_id: "user-123", created_at: now - 1000, expires_at: now + 3600000,
        revoked_at: null, user_status: "active", email_verified_at: now - 2000
      }) }; }};
    }
    if (/FROM business_memberships/.test(sql)) {
      return { bind() { return { first: async () => ({
        user_id: "user-123", business_id: "biz-1", role: membershipRole
      }) }; }};
    }
    throw new Error("Unexpected database query");
  }};
  const payload = JSON.stringify({ name: "Workshop", description: "Service centre" });
  const denied = await worker.fetch(new Request("https://botnexa.test/account/businesses/biz-1/profile", {
    method: "PUT",
    headers: { Origin: "https://attacker.example", "Content-Type": "application/json", Cookie: "bn_account=" + token },
    body: payload
  }), { ...env, BOTNEXA_DB: db });
  assert.equal(denied.status, 403);
  membershipRole = "owner";
  const wrongOrigin = await worker.fetch(new Request("https://botnexa.test/account/businesses/biz-1/profile", {
    method: "PUT",
    headers: { Origin: "https://attacker.example", "Content-Type": "application/json", Cookie: "bn_account=" + token },
    body: payload
  }), { ...env, BOTNEXA_DB: db });
  assert.equal(wrongOrigin.status, 403);
});


test("account business profile owner can update only the authorized active business", async () => {
  const { createSessionToken, hashSessionToken } = await import("../account-security.js");
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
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
  const originalPrepare = db.prepare.bind(db);
  db.prepare = sql => {
    if (/FROM account_sessions s JOIN users u/.test(sql)) {
      return { bind(value) {
        assert.equal(value, tokenHash);
        return { first: async () => ({
          user_id: "user-123", created_at: now - 1000, expires_at: now + 3600000,
          revoked_at: null, user_status: "active", email_verified_at: now - 2000
        }) };
      }};
    }
    if (/FROM business_memberships/.test(sql)) {
      return { bind(userId, businessId) {
        assert.equal(userId, "user-123");
        assert.equal(businessId, "biz-1");
        return { first: async () => ({ user_id: userId, business_id: businessId, role: "owner" }) };
      }};
    }
    return originalPrepare(sql);
  };
  const response = await worker.fetch(new Request("https://botnexa.test/account/businesses/biz-1/profile", {
    method: "PUT",
    headers: { Origin: "https://botnexa.test", "Content-Type": "application/json", Cookie: "bn_account=" + token },
    body: JSON.stringify({ name: "Workshop", description: "Repairs", services: "UPS" })
  }), { ...env, BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, businessId: "biz-1" });
  assert.equal(statements.length, 2);
  assert.match(statements[0].sql, /UPDATE businesses SET name/);
  assert.match(statements[1].sql, /WHERE EXISTS \(SELECT 1 FROM businesses WHERE id = \? AND status = 'active'\)/);
  assert.equal(statements[1].values.length, 8);
  assert.equal(statements[1].values[0], "biz-1");
  assert.equal(statements[1].values[7], "biz-1");
});


test("account business profile writes reject missing origin, wrong content type, malformed JSON and oversized bodies", async () => {
  const { createSessionToken, hashSessionToken } = await import("../account-security.js");
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  const db = { prepare(sql) {
    if (/FROM account_sessions s JOIN users u/.test(sql)) {
      return { bind(value) {
        assert.equal(value, tokenHash);
        return { first: async () => ({
          user_id: "user-123", created_at: now - 1000, expires_at: now + 3600000,
          revoked_at: null, user_status: "active", email_verified_at: now - 2000
        }) };
      }};
    }
    assert.match(sql, /FROM business_memberships/);
    return { bind(userId, businessId) {
      assert.deepEqual([userId, businessId], ["user-123", "biz-1"]);
      return { first: async () => ({ user_id: userId, business_id: businessId, role: "owner" }) };
    }};
  }};
  const baseHeaders = { Cookie: "bn_account=" + token };
  const cases = [
    {
      name: "missing Origin",
      headers: { ...baseHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Workshop" }),
      status: 403
    },
    {
      name: "wrong content type",
      headers: { ...baseHeaders, Origin: "https://botnexa.test", "Content-Type": "text/plain" },
      body: JSON.stringify({ name: "Workshop" }),
      status: 415
    },
    {
      name: "malformed JSON",
      headers: { ...baseHeaders, Origin: "https://botnexa.test", "Content-Type": "application/json" },
      body: "{",
      status: 400
    },
    {
      name: "oversized body",
      headers: { ...baseHeaders, Origin: "https://botnexa.test", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Workshop", description: "x".repeat(21 * 1024) }),
      status: 413
    }
  ];
  for (const item of cases) {
    const response = await worker.fetch(new Request("https://botnexa.test/account/businesses/biz-1/profile", {
      method: "PUT", headers: item.headers, body: item.body
    }), { ...env, BOTNEXA_DB: db });
    assert.equal(response.status, item.status, item.name);
  }
});

test("staff members cannot update a business profile even with a valid same-origin request", async () => {
  const { createSessionToken, hashSessionToken } = await import("../account-security.js");
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  const db = { prepare(sql) {
    if (/FROM account_sessions s JOIN users u/.test(sql)) {
      return { bind(value) {
        assert.equal(value, tokenHash);
        return { first: async () => ({
          user_id: "staff-1", created_at: now - 1000, expires_at: now + 3600000,
          revoked_at: null, user_status: "active", email_verified_at: now - 2000
        }) };
      }};
    }
    assert.match(sql, /FROM business_memberships/);
    return { bind(userId, businessId) {
      assert.deepEqual([userId, businessId], ["staff-1", "biz-1"]);
      return { first: async () => ({ user_id: userId, business_id: businessId, role: "staff" }) };
    }};
  }};
  const response = await worker.fetch(new Request("https://botnexa.test/account/businesses/biz-1/profile", {
    method: "PUT",
    headers: {
      Origin: "https://botnexa.test",
      "Content-Type": "application/json",
      Cookie: "bn_account=" + token
    },
    body: JSON.stringify({ name: "Unauthorized Edit" })
  }), { ...env, BOTNEXA_DB: db });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Business access denied." });
});

test("health endpoint confirms the D1 database is reachable", async () => {
  let queriedSql = "";
  const response = await worker.fetch(
    new Request("https://botnexa.test/api/health"),
    {
      BOTNEXA_DB: {
        prepare(sql) {
          queriedSql = sql;
          return { first: async () => ({ value: 1 }) };
        }
      }
    }
  );
  assert.equal(response.status, 200);
  assert.equal(queriedSql, "SELECT 1");
  assert.deepEqual(await response.json(), {
    status: "online",
    database: "connected"
  });
});

test("health endpoint reports database unavailable without exposing internals", async () => {
  const response = await worker.fetch(
    new Request("https://botnexa.test/api/health"),
    {}
  );
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    status: "error",
    database: "unavailable"
  });
});

test("chat endpoint rejects invalid JSON before contacting the AI provider", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid"
  }), { ...env, OPENROUTER_API_KEY: "test-key" });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Invalid JSON." });
});

test("chat endpoint requires the latest message to be from the user", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "assistant", content: "Hello" }]
    })
  }), { ...env, OPENROUTER_API_KEY: "test-key" });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: "The latest message must be from the user."
  });
});

test("chat endpoint rejects oversized message batches before contacting the AI provider", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: "x".repeat(4001) }]
    })
  }), { ...env, OPENROUTER_API_KEY: "test-key" });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: "Each message must contain a valid role and a message of up to 4,000 characters."
  });
});


test("chat endpoint fails closed when the rate-limit binding is missing", async () => {
  let providerCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { providerCalls++; return new Response("{}"); };
  try {
    const response = await worker.fetch(new Request("https://botnexa.test/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.10" },
      body: JSON.stringify({ message: "Hello" })
    }), { ...env, OPENROUTER_API_KEY: "test-key" });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "The chat service is temporarily unavailable." });
    assert.equal(providerCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat endpoint returns 429 and skips the AI provider when rate limited", async () => {
  let providerCalls = 0;
  let limiterKey = "";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { providerCalls++; return new Response("{}"); };
  try {
    const response = await worker.fetch(new Request("https://botnexa.test/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.11" },
      body: JSON.stringify({ message: "Hello" })
    }), {
      ...env,
      OPENROUTER_API_KEY: "test-key",
      BOTNEXA_CHAT_LIMITER: {
        limit: async ({ key }) => { limiterKey = key; return { success: false }; }
      }
    });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("Retry-After"), "60");
    assert.deepEqual(await response.json(), {
      error: "Too many requests. Please wait a moment and try again."
    });
    assert.equal(limiterKey, "public-chat:203.0.113.11");
    assert.equal(providerCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat endpoint permits an allowed request through the configured limiter", async () => {
  let limiterCalls = 0;
  let modelCalls = 0;
  const response = await worker.fetch(new Request("https://botnexa.test/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.12" },
    body: JSON.stringify({ message: "Hello" })
  }), {
    ...env,
    AI: {
      run: async (model, input) => {
        modelCalls++;
        assert.equal(model, "@cf/zai-org/glm-4.7-flash");
        assert.ok(Array.isArray(input.messages));
        return { response: "Hello from Emmy." };
      }
    },
    BOTNEXA_CHAT_LIMITER: {
      limit: async ({ key }) => {
        limiterCalls++;
        assert.equal(key, "public-chat:203.0.113.12");
        return { success: true };
      }
    }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reply: "Hello from Emmy.", conversationId: null });
  assert.equal(limiterCalls, 1);
  assert.equal(modelCalls, 1);
});

test("chat endpoint fails closed when the rate limiter throws", async () => {
  let providerCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { providerCalls++; return new Response("{}"); };
  try {
    const response = await worker.fetch(new Request("https://botnexa.test/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.13" },
      body: JSON.stringify({ message: "Hello" })
    }), {
      ...env,
      OPENROUTER_API_KEY: "test-key",
      BOTNEXA_CHAT_LIMITER: { limit: async () => { throw new Error("binding unavailable"); } }
    });
    assert.equal(response.status, 503);
    assert.equal(providerCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("voice transcription rejects cross-origin requests", async () => {
  let modelCalls = 0;
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" }), "voice.webm");
  const response = await worker.fetch(new Request("https://botnexa.test/api/voice/transcribe", {
    method: "POST",
    headers: { Origin: "https://attacker.example", "CF-Connecting-IP": "203.0.113.20" },
    body: form
  }), { ...env, AI: { run: async () => { modelCalls++; return { text: "hello" }; } } });
  assert.equal(response.status, 403);
  assert.equal(modelCalls, 0);
});

test("voice transcription rejects requests when the free AI binding is missing", async () => {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" }), "voice.webm");
  const response = await worker.fetch(new Request("https://botnexa.test/api/voice/transcribe", {
    method: "POST",
    headers: { Origin: "https://botnexa.test", "CF-Connecting-IP": "203.0.113.21" },
    body: form
  }), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "The free voice service is not connected yet. Please try again later."
  });
});

test("voice transcription sends validated audio bytes to Cloudflare Whisper", async () => {
  let limiterKey = "";
  let modelName = "";
  let audioBytes = [];
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([11, 22, 33, 44])], { type: "audio/webm" }), "voice.webm");
  const response = await worker.fetch(new Request("https://botnexa.test/api/voice/transcribe", {
    method: "POST",
    headers: { Origin: "https://botnexa.test", "CF-Connecting-IP": "203.0.113.22" },
    body: form
  }), {
    ...env,
    AI: {
      run: async (model, input) => {
        modelName = model;
        audioBytes = input.audio;
        return { text: "Hello from Whisper." };
      }
    },
    BOTNEXA_CHAT_LIMITER: {
      limit: async ({ key }) => {
        limiterKey = key;
        return { success: true };
      }
    }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { text: "Hello from Whisper." });
  assert.equal(modelName, "@cf/openai/whisper");
  assert.deepEqual(audioBytes, [11, 22, 33, 44]);
  assert.equal(limiterKey, "public-voice-transcribe:203.0.113.22");
});

test("voice transcription fails closed when the client IP is missing", async () => {
  let limiterCalls = 0;
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" }), "voice.webm");
  const response = await worker.fetch(new Request("https://botnexa.test/api/voice/transcribe", {
    method: "POST",
    headers: { Origin: "https://botnexa.test" },
    body: form
  }), {
    ...env,
    AI: { run: async () => ({ text: "should not run" }) },
    BOTNEXA_CHAT_LIMITER: { limit: async () => { limiterCalls++; return { success: true }; } }
  });
  assert.equal(response.status, 503);
  assert.equal(limiterCalls, 0);
});

test("voice transcription returns 429 when the rate limiter denies a recording", async () => {
  let modelCalls = 0;
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" }), "voice.webm");
  const response = await worker.fetch(new Request("https://botnexa.test/api/voice/transcribe", {
    method: "POST",
    headers: { Origin: "https://botnexa.test", "CF-Connecting-IP": "203.0.113.23" },
    body: form
  }), {
    ...env,
    AI: { run: async () => { modelCalls++; return { text: "should not run" }; } },
    BOTNEXA_CHAT_LIMITER: { limit: async () => ({ success: false }) }
  });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
  assert.equal(modelCalls, 0);
});

test("voice transcription rejects unsupported audio types before calling Whisper", async () => {
  let modelCalls = 0;
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "text/plain" }), "voice.txt");
  const response = await worker.fetch(new Request("https://botnexa.test/api/voice/transcribe", {
    method: "POST",
    headers: { Origin: "https://botnexa.test", "CF-Connecting-IP": "203.0.113.24" },
    body: form
  }), {
    ...env,
    AI: { run: async () => { modelCalls++; return { text: "should not run" }; } },
    BOTNEXA_CHAT_LIMITER: { limit: async () => ({ success: true }) }
  });
  assert.equal(response.status, 415);
  assert.equal(modelCalls, 0);
});


test("voice transcription rejects cross-origin requests before rate limiting or Whisper", async () => {
  let limiterCalls = 0;
  let modelCalls = 0;
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" }), "voice.webm");
  const response = await worker.fetch(new Request("https://botnexa.test/api/voice/transcribe", {
    method: "POST",
    headers: { Origin: "https://attacker.example", "CF-Connecting-IP": "203.0.113.25" },
    body: form
  }), {
    ...env,
    AI: { run: async () => { modelCalls++; return { text: "should not run" }; } },
    BOTNEXA_CHAT_LIMITER: { limit: async () => { limiterCalls++; return { success: true }; } }
  });
  assert.equal(response.status, 403);
  assert.equal(limiterCalls, 0);
  assert.equal(modelCalls, 0);
});

test("voice transcription fails closed when the Workers AI binding is missing", async () => {
  let limiterCalls = 0;
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" }), "voice.webm");
  const response = await worker.fetch(new Request("https://botnexa.test/api/voice/transcribe", {
    method: "POST",
    headers: { Origin: "https://botnexa.test", "CF-Connecting-IP": "203.0.113.26" },
    body: form
  }), {
    ...env,
    AI: undefined,
    BOTNEXA_CHAT_LIMITER: { limit: async () => { limiterCalls++; return { success: true }; } }
  });
  assert.equal(response.status, 503);
  assert.equal(limiterCalls, 0);
});

test("voice transcription rejects non-multipart uploads before reading audio", async () => {
  let modelCalls = 0;
  const response = await worker.fetch(new Request("https://botnexa.test/api/voice/transcribe", {
    method: "POST",
    headers: {
      Origin: "https://botnexa.test",
      "CF-Connecting-IP": "203.0.113.27",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ file: "not-a-recording" })
  }), {
    ...env,
    AI: { run: async () => { modelCalls++; return { text: "should not run" }; } },
    BOTNEXA_CHAT_LIMITER: { limit: async () => ({ success: true }) }
  });
  assert.equal(response.status, 415);
  assert.equal(modelCalls, 0);
});
