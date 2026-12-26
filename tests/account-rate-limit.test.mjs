import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

import {
  checkAccountRateLimit,
  checkAccountRequestRateLimit,
  getTrustedClientIp
} from "../account-security.js";

function request(headers = {}) {
  return new Request("https://botnexa-api.mfiqoo.workers.dev/account/login", {
    headers
  });
}

test("trusted client IP comes only from Cloudflare's validated header", () => {
  assert.equal(
    getTrustedClientIp(request({ "CF-Connecting-IP": "203.0.113.8" })),
    "203.0.113.8"
  );
  assert.equal(
    getTrustedClientIp(request({
      "X-Forwarded-For": "203.0.113.9"
    })),
    null
  );
  assert.equal(
    getTrustedClientIp(request({
      "CF-Connecting-IP": "203.0.113.8, 198.51.100.2",
      "X-Forwarded-For": "203.0.113.9"
    })),
    null
  );
  assert.equal(getTrustedClientIp(request({ "CF-Connecting-IP": "999.1.1.1" })), null);
  assert.equal(getTrustedClientIp(request({ "CF-Connecting-IP": " 203.0.113.8 " })), "203.0.113.8");
  assert.equal(getTrustedClientIp(request({ "CF-Connecting-IP": "2001:db8::1" })), "2001:db8::1");
});

test("account rate limit stores a keyed digest instead of the raw subject", async () => {
  const now = 1_800_000_000_000;
  const windowMs = 60_000;
  const windowEnd = Math.floor(now / windowMs) * windowMs + windowMs;
  let bound;
  const db = {
    prepare(sql) {
      assert.match(sql, /ON CONFLICT\(scope, subject_hash, window_start\)/);
      return {
        bind(...values) {
          bound = values;
          return {
            async first() {
              return { attempt_count: 1, window_end: windowEnd };
            }
          };
        }
      };
    }
  };

  const result = await checkAccountRateLimit(
    db, "login", "Person@example.com", "a".repeat(32), now, windowMs, 5
  );
  assert.deepEqual(result, {
    allowed: true,
    remaining: 4,
    resetAt: windowEnd
  });
  assert.equal(bound[0], "login");
  assert.match(bound[1], /^[a-f0-9]{64}$/);
  assert.notEqual(bound[1], "Person@example.com");
  assert.equal(bound[2], Math.floor(now / windowMs) * windowMs);
  assert.equal(bound[3], windowEnd);
  assert.equal(bound[4], now);
  assert.equal(bound[5], 5);
});

test("account rate limit denies invalid configuration and database failures", async () => {
  const brokenDb = {
    prepare() {
      throw new Error("database unavailable");
    }
  };
  const goodDb = {
    prepare() {
      return { bind() { return { async first() { return null; } }; } };
    }
  };

  for (const result of [
    await checkAccountRateLimit(null, "login", "person@example.com", "a".repeat(32)),
    await checkAccountRateLimit(goodDb, "unknown", "person@example.com", "a".repeat(32)),
    await checkAccountRateLimit(goodDb, "login", "person@example.com", "short"),
    await checkAccountRateLimit(brokenDb, "login", "person@example.com", "a".repeat(32))
  ]) {
    assert.equal(result.allowed, false);
    assert.equal(result.remaining, 0);
  }
});

test("account rate limit rejects malformed or excessive database counters", async () => {
  for (const row of [
    { attempt_count: 0, window_end: 1_800_000_060_000 },
    { attempt_count: 6, window_end: 1_800_000_060_000 },
    { attempt_count: "1", window_end: 1_800_000_060_000 },
    { attempt_count: 1, window_end: 1_800_000_000_000 }
  ]) {
    const db = {
      prepare() {
        return { bind() { return { async first() { return row; } }; } };
      }
    };
    const result = await checkAccountRateLimit(
      db, "login", "person@example.com", "b".repeat(32),
      1_800_000_000_000, 60_000, 5
    );
    assert.equal(result.allowed, false);
  }
});


test("route limiter atomically enforces both normalized email and trusted Cloudflare IP", async () => {
  const now = 1_800_000_000_000;
  const windowMs = 15 * 60 * 1000;
  const windowEnd = Math.floor(now / windowMs) * windowMs + windowMs;
  let sqlSeen = "";
  let bound = [];
  const db = {
    prepare(sql) {
      sqlSeen = sql;
      return {
        bind(...values) {
          bound = values;
          return {
            async all() {
              return {
                results: [
                  { scope: "register", subject_hash: values[1], attempt_count: 1, window_end: windowEnd },
                  { scope: "register", subject_hash: values[6], attempt_count: 1, window_end: windowEnd }
                ]
              };
            }
          };
        }
      };
    }
  };

  const result = await checkAccountRequestRateLimit(
    request({ "CF-Connecting-IP": "203.0.113.21" }),
    " Owner@Example.com ",
    db,
    "register",
    "c".repeat(32),
    now,
    windowMs,
    5
  );

  assert.equal(result.allowed, true);
  assert.equal(result.remaining, 4);
  assert.equal(result.resetAt, windowEnd);
  assert.match(sqlSeen, /WITH incoming/);
  assert.match(sqlSeen, /RETURNING scope, subject_hash, attempt_count, window_end/);
  assert.equal(bound.length, 12);
  assert.equal(bound[0], "register");
  assert.equal(bound[5], "register");
  assert.match(bound[1], /^[a-f0-9]{64}$/);
  assert.match(bound[6], /^[a-f0-9]{64}$/);
  assert.notEqual(bound[1], bound[6]);
  assert.equal(bound[10], 5);
  assert.equal(bound[11], 5);
});

test("route limiter fails closed without a trusted IP, dedicated secret, or atomic bucket result", async () => {
  let databaseCalls = 0;
  const db = {
    prepare() {
      databaseCalls += 1;
      return {
        bind() {
          return { async all() { return { results: [] }; } };
        }
      };
    }
  };

  const missingIp = await checkAccountRequestRateLimit(
    request({ "X-Forwarded-For": "203.0.113.21" }),
    "owner@example.com", db, "register", "d".repeat(32)
  );
  assert.equal(missingIp.allowed, false);
  assert.equal(databaseCalls, 0);

  const missingSecret = await checkAccountRequestRateLimit(
    request({ "CF-Connecting-IP": "203.0.113.21" }),
    "owner@example.com", db, "register", ""
  );
  assert.equal(missingSecret.allowed, false);
  assert.equal(databaseCalls, 0);

  const incompleteBuckets = await checkAccountRequestRateLimit(
    request({ "CF-Connecting-IP": "203.0.113.21" }),
    "owner@example.com", db, "register", "d".repeat(32)
  );
  assert.equal(incompleteBuckets.allowed, false);
  assert.equal(databaseCalls, 1);
});
