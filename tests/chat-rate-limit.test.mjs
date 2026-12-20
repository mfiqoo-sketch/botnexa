import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const url = "https://botnexa-api.test/api/chat";
const validBody = JSON.stringify({
  messages: [{ role: "user", content: "Hello" }]
});

function request(body = validBody, ip = "203.0.113.10") {
  const headers = { "Content-Type": "application/json" };
  if (ip !== null) headers["CF-Connecting-IP"] = ip;
  return new Request(url, { method: "POST", headers, body });
}

function baseEnv(limiter) {
  return {
    AI: { run: async () => ({ response: "test" }) },
    BOTNEXA_CHAT_LIMITER: limiter
  };
}

test("public chat fails closed when the rate-limit binding is missing", async () => {
  const response = await worker.fetch(request(), baseEnv(undefined));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /temporarily unavailable/i);
});

test("public chat fails closed when the trusted client IP is missing", async () => {
  let limiterCalls = 0;
  const limiter = { limit: async () => { limiterCalls++; return { success: true }; } };
  const response = await worker.fetch(request(validBody, null), baseEnv(limiter));
  assert.equal(response.status, 503);
  assert.equal(limiterCalls, 0);
});

test("public chat returns 429 and Retry-After when the limiter denies a request", async () => {
  let receivedKey = "";
  const limiter = {
    limit: async ({ key }) => {
      receivedKey = key;
      return { success: false };
    }
  };
  const response = await worker.fetch(request(), baseEnv(limiter));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
  assert.equal(receivedKey, "public-chat:203.0.113.10");
});

test("public chat fails closed when the rate-limit service throws", async () => {
  const limiter = { limit: async () => { throw new Error("simulated limiter outage"); } };
  const response = await worker.fetch(request(), baseEnv(limiter));
  assert.equal(response.status, 503);
});

test("invalid chat payload is rejected before consuming a rate-limit request", async () => {
  let limiterCalls = 0;
  const limiter = { limit: async () => { limiterCalls++; return { success: true }; } };
  const response = await worker.fetch(
    request(JSON.stringify({ messages: [{ role: "user", content: " " }] })),
    baseEnv(limiter)
  );
  assert.equal(response.status, 400);
  assert.equal(limiterCalls, 0);
});
