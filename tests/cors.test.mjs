import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const allowedOrigin = "https://mfiqoo-sketch.github.io";

async function preflight({ origin = allowedOrigin, method = "GET", headers = "content-type" } = {}) {
  return worker.fetch(new Request("https://botnexa-api.mfiqoo.workers.dev/api/health", {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": method,
      "Access-Control-Request-Headers": headers
    }
  }), {});
}

test("CORS preflight accepts the configured site and approved request shape", async () => {
  const response = await preflight();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), allowedOrigin);
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "GET, POST, PUT, DELETE, OPTIONS");
  assert.equal(response.headers.get("Access-Control-Allow-Headers"), "Content-Type");
});

test("CORS preflight rejects unapproved origins", async () => {
  const response = await preflight({ origin: "https://example.com" });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});

test("CORS preflight rejects unapproved methods", async () => {
  const response = await preflight({ method: "PATCH" });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});

test("CORS preflight rejects unapproved request headers", async () => {
  const response = await preflight({ headers: "content-type, authorization" });
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});


test("CORS preflight accepts the exact Worker origin for same-origin hosting", async () => {
  const workerOrigin = "https://botnexa-api.mfiqoo.workers.dev";
  const response = await preflight({ origin: workerOrigin, method: "DELETE" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), workerOrigin);
  assert.match(response.headers.get("Access-Control-Allow-Methods") || "", /DELETE/);
});
