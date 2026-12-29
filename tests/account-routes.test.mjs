import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { hashPassword, createSessionToken, hashSessionToken } from "../account-security.js";
import worker from "../worker.js";

globalThis.crypto ??= webcrypto;

const base = "https://botnexa-api.mfiqoo.workers.dev";
const siteOrigin = "https://mfiqoo-sketch.github.io";

async function request(path, method = "GET", headers = {}, env = {}) {
  return worker.fetch(new Request(base + path, { method, headers }), { ACCOUNT_AUTH_ENABLED: "true", ...env });
}

test("account login creates a hardened session after both rate-limit buckets and verified credentials pass", async () => {
  const email = "Owner@Example.com";
  const password = "A-long-valid-password-2026!";
  const passwordHash = await hashPassword(password);
  const calls = [];
  const db = {
    prepare(query) {
      const statement = {
        query, args: [],
        bind(...args) { this.args = args; return this; },
        async all() {
          calls.push({ kind: "all", query, args: this.args });
          assert.match(query, /INSERT INTO account_rate_limits/);
          return {
            results: [0, 1].map(index => ({
              scope: this.args[index * 5],
              subject_hash: this.args[index * 5 + 1],
              attempt_count: 1,
              window_end: this.args[index * 5 + 3]
            }))
          };
        },
        async first() {
          calls.push({ kind: "first", query, args: this.args });
          if (query.includes("FROM users")) {
            return {
              id: "verified-owner",
              password_hash: passwordHash,
              status: "active",
              email_verified_at: Date.now() - 1000
            };
          }
          return null;
        },
        async run() {
          calls.push({ kind: "run", query, args: this.args });
          return { meta: { changes: 1 } };
        }
      };
      return statement;
    }
  };
  const response = await worker.fetch(new Request(base + "/account/login", {
    method: "POST",
    headers: {
      Origin: base,
      "Content-Type": "application/json",
      "CF-Connecting-IP": "203.0.113.20"
    },
    body: JSON.stringify({ email, password })
  }), {
    ACCOUNT_AUTH_ENABLED: "true",
    BOTNEXA_DB: db,
    ACCOUNT_RATE_LIMIT_SECRET: "r".repeat(32)
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    authenticated: true,
    userId: "verified-owner"
  });
  const cookie = response.headers.get("Set-Cookie");
  assert.match(cookie, /^bn_account=[A-Za-z0-9_-]{43}; Max-Age=28800; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
  assert.equal(response.headers.get("Cache-Control"), "no-store");

  const rateLimit = calls.find(call => call.kind === "all");
  assert.equal(rateLimit.args.length, 12);
  assert.equal(rateLimit.args[0], "login");
  assert.equal(rateLimit.args[5], "login");
  const lookup = calls.find(call => call.query.includes("FROM users"));
  assert.deepEqual(lookup.args, [email.toLowerCase()]);
  const sessionInsert = calls.find(call => call.query.includes("INSERT INTO account_sessions"));
  assert.ok(sessionInsert);
  assert.equal(sessionInsert.args[1], "verified-owner");
  assert.equal(sessionInsert.args.includes(password), false);
  assert.equal(sessionInsert.args.includes(email), false);
});

test("account login rejects missing or foreign Origin before database access", async () => {
  for (const headers of [
    { "Content-Type": "application/json" },
    { Origin: "https://attacker.example", "Content-Type": "application/json" }
  ]) {
    const response = await request("/account/login", "POST", headers, {
      BOTNEXA_DB: emptyAccountDb,
      ACCOUNT_RATE_LIMIT_SECRET: "x".repeat(32)
    });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("Set-Cookie"), null);
  }
});

test("account login validates method, content type and bounded JSON before database access", async () => {
  const wrongMethod = await request("/account/login", "GET");
  assert.equal(wrongMethod.status, 405);
  const wrongType = await request("/account/login", "POST", {
    Origin: base, "Content-Type": "text/plain"
  });
  assert.equal(wrongType.status, 415);
  const malformed = await request("/account/login", "POST", {
    Origin: base, "Content-Type": "application/json"
  });
  assert.equal(malformed.status, 400);
  const invalidFields = await worker.fetch(new Request(base + "/account/login", {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "not-an-email", password: "short" })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: emptyAccountDb });
  assert.equal(invalidFields.status, 400);
});

test("account login fails closed when D1 or the dedicated rate-limit secret is missing", async () => {
  const body = JSON.stringify({ email: "owner@example.com", password: "A-long-valid-password-123!" });
  const response = await worker.fetch(new Request(base + "/account/login", {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "A-long-valid-password-123!" })
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: emptyAccountDb, ACCOUNT_RATE_LIMIT_SECRET: "" });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.deepEqual(await response.json(), {
    error: "Account service is temporarily unavailable."
  });
});

test("account login returns 429 when either rate-limit subject is capped", async () => {
  const rateLimitedDb = {
    prepare() {
      return {
        bind() {
          return {
            async all() { return { results: [] }; }
          };
        }
      };
    }
  };
  const response = await worker.fetch(new Request(base + "/account/login", {
    method: "POST",
    headers: {
      Origin: base,
      "Content-Type": "application/json",
      "CF-Connecting-IP": "203.0.113.10"
    },
    body: JSON.stringify({
      email: "owner@example.com",
      password: "A-long-valid-password-123!"
    })
  }), {
    ACCOUNT_AUTH_ENABLED: "true",
    BOTNEXA_DB: rateLimitedDb,
    ACCOUNT_RATE_LIMIT_SECRET: "x".repeat(32)
  });
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("Retry-After")) > 0);
  assert.equal(response.headers.get("Set-Cookie"), null);
});

test("account login fails closed without Cloudflare's trusted client IP", async () => {
  const response = await worker.fetch(new Request(base + "/account/login", {
    method: "POST",
    headers: {
      Origin: base,
      "Content-Type": "application/json",
      "X-Forwarded-For": "203.0.113.10"
    },
    body: JSON.stringify({
      email: "owner@example.com",
      password: "A-long-valid-password-123!"
    })
  }), {
    ACCOUNT_AUTH_ENABLED: "true",
    BOTNEXA_DB: emptyAccountDb,
    ACCOUNT_RATE_LIMIT_SECRET: "x".repeat(32)
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.deepEqual(await response.json(), {
    error: "Account service is temporarily unavailable."
  });
});

test("account identity route fails closed when the D1 binding is unavailable", async () => {
  const response = await request("/account/me");
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: "Account service is temporarily unavailable."
  });
});

test("account identity route rejects unsupported methods", async () => {
  const response = await request("/account/me", "POST");
  assert.equal(response.status, 405);
});

test("account business list fails closed when the D1 binding is unavailable", async () => {
  const response = await request("/account/businesses");
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("account logout preserves its cookie when D1 is unavailable", async () => {
  const response = await request("/account/logout", "POST", {
    Origin: base,
    Cookie: "bn_account=" + "a".repeat(43)
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Set-Cookie"), null);
});

test("account logout rejects a missing or foreign Origin before database access", async () => {
  const missingOrigin = await request("/account/logout", "POST");
  assert.equal(missingOrigin.status, 403);

  const foreignOrigin = await request("/account/logout", "POST", {
    Origin: "https://example.com"
  });
  assert.equal(foreignOrigin.status, 403);
});

test("account logout rejects unsupported methods", async () => {
  const response = await request("/account/logout", "GET", {
    Origin: siteOrigin
  });
  assert.equal(response.status, 405);
});

test("account business profile rejects unsupported methods before database access", async () => {
  const response = await request("/account/businesses/test-business/profile", "DELETE");
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), {
    error: "Method not allowed."
  });
});

test("account business profile rejects PATCH without requiring a database", async () => {
  const response = await request("/account/businesses/test-business/profile", "PATCH");
  assert.equal(response.status, 405);
});

test("account business profile read fails closed when D1 is unavailable", async () => {
  const response = await request("/account/businesses/test-business/profile", "GET");
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: "Account service is temporarily unavailable."
  });
});

test("account business profile update fails closed when D1 is unavailable", async () => {
  const response = await request("/account/businesses/test-business/profile", "PUT", {
    Origin: siteOrigin,
    "Content-Type": "application/json"
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("account business list rejects unsupported methods before database access", async () => {
  for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
    const response = await request("/account/businesses", method);
    assert.equal(response.status, 405, method);
    assert.deepEqual(await response.json(), {
      error: "Method not allowed."
    });
  }
});

test("all account routes fail closed before D1 access when the account release flag is absent", async () => {
  let databaseTouches = 0;
  const guardedDb = {
    prepare() {
      databaseTouches++;
      throw new Error("Disabled account routes must not touch D1.");
    },
    batch() {
      databaseTouches++;
      throw new Error("Disabled account routes must not touch D1.");
    }
  };
  const paths = [
    ["/account/login", "POST"],
    ["/account/me", "GET"],
    ["/account/businesses", "GET"],
    ["/account/businesses/example/profile", "GET"],
    ["/account/register", "POST"],
    ["/account/verify-email", "POST"],
    ["/account/request-password-reset", "POST"]
  ];

  for (const [path, method] of paths) {
    const response = await worker.fetch(new Request(base + path, {
      method,
      headers: method === "POST" ? {
        Origin: base,
        "Content-Type": "application/json"
      } : {}
    }), { BOTNEXA_DB: guardedDb });
    assert.equal(response.status, 503, path);
    assert.equal(response.headers.get("Cache-Control"), "no-store", path);
    assert.deepEqual(await response.json(), {
      error: "Account services are not enabled."
    }, path);
  }
  assert.equal(databaseTouches, 0);
});

test("self-service account endpoints remain unavailable until release gates are met", async () => {
  const endpoints = [
    "/account/register",
    "/account/verify-email",
    "/account/resend-verification",
    "/account/request-password-reset",
    "/account/reset-password"
  ];

  for (const path of endpoints) {
    const response = await worker.fetch(new Request(base + path, {
      method: "POST",
      headers: { Origin: siteOrigin, "Content-Type": "application/json" }
    }), {});
    assert.equal(response.status, 503, path);
    assert.equal(response.headers.get("Set-Cookie"), null, path);
    assert.deepEqual(await response.json(), { error: "Account services are not enabled." }, path);
  }
});

const emptyAccountDb = {
  prepare() {
    throw new Error("Unauthenticated requests must not query D1.");
  }
};

test("account identity route requires a session before querying D1", async () => {
  const response = await request("/account/me", "GET", {}, {
    BOTNEXA_DB: emptyAccountDb
  });
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: "Authentication required."
  });
});


test("account business list returns only active businesses linked to the authenticated user", async () => {
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const calls = [];
  const now = Date.now();
  const db = {
    prepare(query) {
      const statement = {
        query, args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          calls.push({ kind: "first", query, args: this.args });
          if (query.includes("FROM account_sessions s JOIN users u")) {
            return {
              user_id: "user-alpha",
              created_at: now - 1000,
              expires_at: now + 60 * 60 * 1000,
              revoked_at: null,
              user_status: "active",
              email_verified_at: now - 2000
            };
          }
          return null;
        },
        async all() {
          calls.push({ kind: "all", query, args: this.args });
          assert.match(query, /JOIN businesses b ON b\.id = m\.business_id/);
          assert.match(query, /WHERE m\.user_id = \? AND b\.status = 'active'/);
          return { results: [
            { id: "business-alpha", name: "Alpha", role: "owner" },
            { id: "business-beta", name: "Beta", role: "staff" }
          ] };
        }
      };
      return statement;
    }
  };
  const response = await worker.fetch(new Request(base + "/account/businesses", {
    headers: { Cookie: "bn_account=" + token }
  }), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db, __testTokenHash: tokenHash });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    businesses: [
      { id: "business-alpha", name: "Alpha", role: "owner" },
      { id: "business-beta", name: "Beta", role: "staff" }
    ]
  });
  const listQuery = calls.find(call => call.kind === "all");
  assert.deepEqual(listQuery.args, ["user-alpha"]);
});

test("account business list requires a session before querying D1", async () => {
  const response = await request("/account/businesses", "GET", {}, {
    BOTNEXA_DB: emptyAccountDb
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    error: "Authentication required."
  });
});

test("account business profile denies access without a session", async () => {
  const response = await request(
    "/account/businesses/test-business/profile",
    "GET",
    {},
    { BOTNEXA_DB: emptyAccountDb }
  );
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    error: "Business access denied."
  });
});

test("CORS preflight allows only the exact current website origin", async () => {
  const allowed = await request("/api/health", "OPTIONS", {
    Origin: siteOrigin,
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "content-type"
  });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), siteOrigin);
  assert.equal(allowed.headers.get("Access-Control-Allow-Methods"), "GET, POST, PUT, DELETE, OPTIONS");
  assert.equal(allowed.headers.get("Access-Control-Allow-Credentials"), null);

  const hostile = await request("/api/health", "OPTIONS", {
    Origin: "https://mfiqoo-sketch.github.io.attacker.example",
    "Access-Control-Request-Method": "POST"
  });
  assert.equal(hostile.status, 403);
  assert.equal(hostile.headers.get("Access-Control-Allow-Origin"), null);
});

test("CORS preflight rejects unsupported methods and request headers", async () => {
  const method = await request("/api/health", "OPTIONS", {
    Origin: siteOrigin,
    "Access-Control-Request-Method": "PATCH"
  });
  assert.equal(method.status, 405);

  const header = await request("/api/health", "OPTIONS", {
    Origin: siteOrigin,
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "authorization, content-type"
  });
  assert.equal(header.status, 400);
});

test("API responses do not enable credentialed cross-site requests", async () => {
  const response = await request("/");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), siteOrigin);
  assert.equal(response.headers.get("Access-Control-Allow-Credentials"), null);
});


const failingAccountDb = {
  prepare() {
    return {
      bind() { return this; },
      async first() { throw new Error("D1 read failure"); },
      async run() { throw new Error("D1 write failure"); }
    };
  }
};

test("account identity route returns a generic unavailable response on session lookup errors", async () => {
  const response = await request("/account/me", "GET", {
    Cookie: "bn_account=" + "b".repeat(43)
  }, { BOTNEXA_DB: failingAccountDb });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: "Account service is temporarily unavailable."
  });
});

test("account logout does not clear the session cookie when D1 revocation fails", async () => {
  const response = await request("/account/logout", "POST", {
    Origin: base,
    Cookie: "bn_account=" + "c".repeat(43)
  }, { BOTNEXA_DB: failingAccountDb });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.deepEqual(await response.json(), {
    error: "Account service is temporarily unavailable."
  });
});

test("account login uses a generic authentication error for unknown accounts", async () => {
  const db = {
    prepare(query) {
      const statement = {
        query,
        args: [],
        bind(...args) { this.args = args; return this; },
        async all() {
          assert.match(query, /INSERT INTO account_rate_limits/);
          return { results: [0, 1].map(index => ({
            scope: this.args[index * 5],
            subject_hash: this.args[index * 5 + 1],
            attempt_count: 1,
            window_end: this.args[index * 5 + 3]
          })) };
        },
        async first() {
          assert.match(query, /FROM users/);
          return null;
        }
      };
      return statement;
    }
  };
  const response = await worker.fetch(new Request(base + "/account/login", {
    method: "POST",
    headers: {
      Origin: base,
      "Content-Type": "application/json",
      "CF-Connecting-IP": "203.0.113.21"
    },
    body: JSON.stringify({
      email: "unknown@example.com",
      password: "A-long-valid-password-2026!"
    })
  }), {
    ACCOUNT_AUTH_ENABLED: "true",
    BOTNEXA_DB: db,
    ACCOUNT_RATE_LIMIT_SECRET: "r".repeat(32)
  });

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    error: "Email or password is incorrect."
  });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Set-Cookie"), null);
});
