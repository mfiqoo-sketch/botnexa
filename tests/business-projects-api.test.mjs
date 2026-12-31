import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin = "https://botnexa-api.test";
const businessId = "business-alpha";
const projectId = "project-123";

function makeDatabase(options = {}) {
  const calls = [];
  const now = Date.now();
  return {
    calls,
    prepare(query) {
      const statement = {
        query, args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          calls.push({ kind: "first", query, args: this.args });
          if (query.includes("FROM account_sessions s JOIN users u")) return {
            user_id: "user-alpha", created_at: now - 1000,
            expires_at: now + 3600000, revoked_at: null,
            user_status: "active", email_verified_at: now - 2000
          };
          if (query.includes("FROM business_memberships")) {
            return options.membership === undefined
              ? { user_id: "user-alpha", business_id: businessId, role: "owner" }
              : options.membership;
          }
          if (query.includes("SELECT id FROM businesses")) return { id: businessId };
          if (query.includes("FROM business_projects WHERE id = ?")) {
            return options.project === undefined
              ? { id: projectId, name: "Website rebuild", description: "New site", status: "planned", dueDate: "2027-02-01" }
              : options.project;
          }
          return null;
        },
        async all() {
          calls.push({ kind: "all", query, args: this.args });
          return { results: options.projects || [
            { id: projectId, name: "Website rebuild", description: "New site", status: "planned", dueDate: "2027-02-01" }
          ] };
        },
        async run() {
          calls.push({ kind: "run", query, args: this.args });
          return { meta: { changes: options.changes ?? 1 } };
        }
      };
      return statement;
    }
  };
}

async function send(path, method, body, options = {}) {
  const token = createSessionToken();
  const db = options.db || makeDatabase(options);
  const headers = { Cookie: "bn_account=" + token };
  if (method !== "GET") {
    headers.Origin = options.origin || origin;
    headers["Content-Type"] = options.contentType || "application/json";
  }
  const request = new Request(origin + path, {
    method, headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const response = await worker.fetch(request, {
    ACCOUNT_AUTH_ENABLED: options.enabled === false ? "false" : "true",
    BOTNEXA_DB: db,
    __testTokenHash: await hashSessionToken(token)
  });
  return { response, db };
}

test("project list is scoped to the selected business", async () => {
  const { response, db } = await send("/account/businesses/" + businessId + "/projects", "GET");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).projects[0].id, projectId);
  const q = db.calls.find(x => x.kind === "all");
  assert.match(q.query, /FROM business_projects WHERE business_id = \?/);
  assert.deepEqual(q.args, [businessId]);
});

test("project detail query requires both project and business identifiers", async () => {
  const { response, db } = await send("/account/businesses/" + businessId + "/projects/" + projectId, "GET");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).project.id, projectId);
  const q = db.calls.find(x => x.query.includes("FROM business_projects WHERE id = ?"));
  assert.deepEqual(q.args, [projectId, businessId]);
});

test("project creation records authenticated creator and tenant", async () => {
  const { response, db } = await send("/account/businesses/" + businessId + "/projects", "POST", {
    name: "New workspace", description: "Build customer portal", status: "in_progress", dueDate: "2027-03-15"
  });
  assert.equal(response.status, 201);
  const q = db.calls.find(x => x.kind === "run" && x.query.includes("INSERT INTO business_projects"));
  assert.deepEqual(q.args.slice(1), [
    businessId, "user-alpha", "New workspace", "Build customer portal",
    "in_progress", "2027-03-15", businessId
  ]);
});

test("project update is scoped by both project and business IDs", async () => {
  const { response, db } = await send("/account/businesses/" + businessId + "/projects/" + projectId, "PUT", {
    name: "Updated project", description: "Revised scope", status: "on_hold", dueDate: ""
  });
  assert.equal(response.status, 200);
  const q = db.calls.find(x => x.kind === "run" && x.query.includes("UPDATE business_projects SET"));
  assert.deepEqual(q.args.slice(-3), [projectId, businessId, businessId]);
  assert.match(q.query, /WHERE id = \? AND business_id = \?/);
});

test("users without membership cannot read another business projects", async () => {
  const { response, db } = await send("/account/businesses/business-other/projects", "GET", undefined, { membership: null });
  assert.equal(response.status, 403);
  assert.equal(db.calls.some(x => x.query.includes("FROM business_projects")), false);
});

test("staff may read projects but cannot create them", async () => {
  const db = makeDatabase({ membership: { user_id: "user-alpha", business_id: businessId, role: "staff" } });
  const { response } = await send("/account/businesses/" + businessId + "/projects", "POST", { name: "Restricted" }, { db });
  assert.equal(response.status, 403);
  assert.equal(db.calls.some(x => x.query.includes("INSERT INTO business_projects")), false);
});

test("invalid status and impossible due dates are rejected before writes", async () => {
  for (const body of [
    { name: "Bad status", status: "deleted" },
    { name: "Bad date", dueDate: "2027-02-30" },
    { name: "Bad format", dueDate: "15-03-2027" },
    { name: "Missing name", name: " " }
  ]) {
    const { response, db } = await send("/account/businesses/" + businessId + "/projects", "POST", body);
    assert.equal(response.status, 400);
    assert.equal(db.calls.some(x => x.kind === "run"), false);
  }
});

test("cross-origin and non-JSON writes are rejected", async () => {
  const a = await send("/account/businesses/" + businessId + "/projects", "POST", { name: "Blocked" }, { origin: "https://attacker.example" });
  assert.equal(a.response.status, 403);
  assert.equal(a.db.calls.some(x => x.kind === "run"), false);
  const b = await send("/account/businesses/" + businessId + "/projects", "POST", { name: "Blocked" }, { contentType: "text/plain" });
  assert.equal(b.response.status, 415);
  assert.equal(b.db.calls.some(x => x.kind === "run"), false);
});

test("projects API stays disabled by default before D1 access", async () => {
  let calls = 0;
  const db = { prepare() { calls++; throw new Error("D1 must not be reached."); } };
  const { response } = await send("/account/businesses/" + businessId + "/projects", "GET", undefined, { db, enabled: false });
  assert.equal(response.status, 503);
  assert.equal(calls, 0);
});

test("update of a record outside the tenant returns not found", async () => {
  const { response, db } = await send("/account/businesses/" + businessId + "/projects/project-other", "PUT", {
    name: "Foreign project"
  }, { changes: 0 });
  assert.equal(response.status, 404);
  const q = db.calls.find(x => x.kind === "run" && x.query.includes("UPDATE business_projects SET"));
  assert.deepEqual(q.args.slice(-3), ["project-other", businessId, businessId]);
});
