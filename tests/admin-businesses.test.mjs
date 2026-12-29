import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const workerPath = new URL("../worker.js", import.meta.url);
const accountSecurityUrl = new URL("../account-security.js", import.meta.url).href;
const aiStudioApiUrl = new URL("../ai-studio-api.js", import.meta.url).href;
const workersAiProviderUrl = new URL("../workers-ai-provider.js", import.meta.url).href;
const source = (await (await import("node:fs/promises")).readFile(workerPath, "utf8")).replace(
  'from "./account-security.js"',
  `from "${accountSecurityUrl}"`
).replace(
  `from "./ai-studio-api.js"`,
  `from "${aiStudioApiUrl}"`
).replace(
  `from "./workers-ai-provider.js"`,
  `from "${workersAiProviderUrl}"`
);
const workerModule = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const worker = workerModule.default;

const admin = {
  ADMIN_USERNAME: "test-admin",
  ADMIN_PASSWORD: "a-long-test-only-secret",
  BOTNEXA_ADMIN_LOGIN_LIMITER: { async limit() { return { success: true }; } }
};

async function loginCookie() {
  const response = await worker.fetch(new Request("https://botnexa.test/admin/login", {
    method: "POST",
    headers: {
      Origin: "https://botnexa.test",
      "CF-Connecting-IP": "203.0.113.20",
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({ username: admin.ADMIN_USERNAME, password: admin.ADMIN_PASSWORD })
  }), admin);
  assert.equal(response.status, 302);
  return response.headers.get("Set-Cookie").split(";")[0];
}

function database() {
  const statements = [];
  const schemaStatements = [];
  const db = {
    statements,
    schemaStatements,
    prepare(query) {
      const statement = {
        query,
        args: [],
        bind(...args) { this.args = args; return this; },
        async run() {
          schemaStatements.push(query);
          return { success: true };
        },
        async first() {
          if (query.includes("FROM conversations WHERE id = ? AND business_id = ?")) {
            return this.args[0] === "conversation-1" && this.args[1] === "business-2"
              ? { id: "conversation-1", status: "open", created_at: "2026-12-20 10:00:00" }
              : null;
          }
          if (query.includes("FROM businesses WHERE id = ?")) {
            return this.args[0] === "business-2"
              ? (query.includes("SELECT id, name")
                ? { id: "business-2", name: "Second Business" }
                : { id: "business-2" })
              : null;
          }
          return null;
        },
        async all() {
          if (query.includes("FROM conversations c")) {
            return { results: [{ id: "conversation-1", status: "open", created_at: "2026-12-20 10:00:00", last_message: "Hello", message_count: 2 }] };
          }
          if (query.includes("FROM messages WHERE conversation_id")) {
            return { results: [{ id: "message-1", role: "user", content: "Hello", created_at: "2026-12-20 10:00:00" }] };
          }
          return { results: [{ id: "business-2", name: "Second Business", created_at: "2026-01-01" }] };
        }
      };
      return statement;
    },
    async batch(items) {
      statements.push(...items);
      return items.map(() => ({ meta: { changes: 1 } }));
    }
  };
  return db;
}

test("business list endpoint requires an authenticated admin session", async () => {
  const response = await worker.fetch(
    new Request("https://botnexa.test/admin/api/businesses"),
    { ...admin, BOTNEXA_DB: database() }
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized." });
});

test("admin can list separate business profiles", async () => {
  const cookie = await loginCookie();
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
    headers: { Cookie: cookie }
  }), { ...admin, BOTNEXA_DB: database() });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).businesses[0].id, "business-2");
});

test("admin can create a business and its empty profile in one D1 batch", async () => {
  const cookie = await loginCookie();
  const db = database();
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ name: "New Business" })
  }), { ...admin, BOTNEXA_DB: db });
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.business.name, "New Business");
  assert.equal(typeof data.business.id, "string");
  assert.equal(db.statements.length, 2);
  assert.equal(db.schemaStatements.length, 1);
  assert.match(db.schemaStatements[0], /CREATE TABLE IF NOT EXISTS business_profiles/);
  assert.match(db.statements[0].query, /INSERT INTO businesses/);
  assert.match(db.statements[1].query, /INSERT INTO business_profiles/);
});

test("admin can load a specific business profile by ID", async () => {
  const cookie = await loginCookie();
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile?businessId=business-2", {
    headers: { Cookie: cookie }
  }), { ...admin, BOTNEXA_DB: database() });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    business: { id: "business-2", name: "Second Business" },
    profile: null
  });
});

test("admin profile endpoint rejects unsupported methods before database access", async () => {
  const cookie = await loginCookie();
  let databaseCalls = 0;
  const guardedDb = {
    prepare() {
      databaseCalls++;
      throw new Error("Unsupported methods must not access D1.");
    }
  };
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
    method: "PATCH",
    headers: { Cookie: cookie, Origin: "https://botnexa.test" }
  }), { ...admin, BOTNEXA_DB: guardedDb });

  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "Method not allowed." });
  assert.equal(databaseCalls, 0);
});

test("admin profile updates must identify an existing business", async () => {
  const cookie = await loginCookie();
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ name: "Unassigned Business" })
  }), { ...admin, BOTNEXA_DB: database() });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Select a business before saving." });
});


test("admin saves the profile to the explicitly selected business", async () => {
  const cookie = await loginCookie();
  const db = database();
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      businessId: "business-2",
      name: "Second Business Updated",
      description: "A separate profile",
      services: "Repair and maintenance",
      pricing: "Contact for quote",
      faq: "Q: Hours? A: Weekdays",
      contact: "Example contact",
      instructions: "Use concise replies"
    })
  }), { ...admin, BOTNEXA_DB: db });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, businessId: "business-2" });
  assert.equal(db.statements.length, 2);
  assert.deepEqual(db.statements[0].args, ["Second Business Updated", "business-2"]);
  assert.match(db.statements[0].query, /UPDATE businesses SET name = \? WHERE id = \?/);
  assert.doesNotMatch(db.statements[0].query, /status\s*=/);
  assert.deepEqual(db.statements[1].args, [
    "business-2",
    "A separate profile",
    "Repair and maintenance",
    "Contact for quote",
    "Q: Hours? A: Weekdays",
    "Example contact",
    "Use concise replies"
  ]);
});

test("admin cannot save a profile for a business that does not exist", async () => {
  const cookie = await loginCookie();
  const db = database();
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ businessId: "unknown-business", name: "Unknown" })
  }), { ...admin, BOTNEXA_DB: db });

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Business not found." });
  assert.equal(db.statements.length, 0);
});

test("admin rejects oversized business profile fields before writing", async () => {
  const cookie = await loginCookie();
  const db = database();
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      businessId: "business-2",
      name: "Second Business",
      description: "x".repeat(3001)
    })
  }), { ...admin, BOTNEXA_DB: db });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Invalid or oversized field: description" });
  assert.equal(db.statements.length, 0);
});


test("admin conversation inbox requires an authenticated session", async () => {
  const response = await worker.fetch(
    new Request("https://botnexa.test/admin/api/conversations?businessId=business-2"),
    { ...admin, BOTNEXA_DB: database() }
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized." });
});

test("admin can list recent conversations for one business", async () => {
  const cookie = await loginCookie();
  const response = await worker.fetch(new Request(
    "https://botnexa.test/admin/api/conversations?businessId=business-2",
    { headers: { Cookie: cookie } }
  ), { ...admin, BOTNEXA_DB: database() });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.conversations[0].id, "conversation-1");
  assert.equal(data.conversations[0].message_count, 2);
});

test("admin can read messages only within the selected business conversation", async () => {
  const cookie = await loginCookie();
  const response = await worker.fetch(new Request(
    "https://botnexa.test/admin/api/conversations?businessId=business-2&conversationId=conversation-1",
    { headers: { Cookie: cookie } }
  ), { ...admin, BOTNEXA_DB: database() });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.conversation.id, "conversation-1");
  assert.equal(data.messages[0].content, "Hello");
});

test("admin conversation inbox requires a valid business ID", async () => {
  const cookie = await loginCookie();
  const response = await worker.fetch(new Request(
    "https://botnexa.test/admin/api/conversations",
    { headers: { Cookie: cookie } }
  ), { ...admin, BOTNEXA_DB: database() });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Select a valid business first." });
});

test("admin business creation rejects missing and foreign Origin before any D1 access", async () => {
  const cookie = await loginCookie();
  let databaseCalls = 0;
  const guardedDb = {
    prepare() {
      databaseCalls++;
      throw new Error("Rejected cross-origin writes must not query D1.");
    }
  };

  for (const origin of [null, "https://attacker.example"]) {
    const headers = {
      Cookie: cookie,
      "Content-Type": "application/json"
    };
    if (origin) headers.Origin = origin;
    const response = await worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Blocked Business" })
    }), { ...admin, BOTNEXA_DB: guardedDb });

    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "Request origin is not allowed." });
  }

  assert.equal(databaseCalls, 0);
});


test("admin profile update rejects missing and foreign Origin before any D1 access", async () => {
  const cookie = await loginCookie();
  let databaseCalls = 0;
  const guardedDb = {
    prepare() {
      databaseCalls++;
      throw new Error("Rejected cross-origin profile writes must not query D1.");
    }
  };

  for (const origin of [null, "https://attacker.example"]) {
    const headers = {
      Cookie: cookie,
      "Content-Type": "application/json"
    };
    if (origin) headers.Origin = origin;
    const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
      method: "POST",
      headers,
      body: JSON.stringify({
        businessId: "business-2",
        name: "Blocked Profile Update"
      })
    }), { ...admin, BOTNEXA_DB: guardedDb });

    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "Request origin is not allowed." });
  }

  assert.equal(databaseCalls, 0);
});

test("admin profile writes require an exact JSON content type before database access", async () => {
  const cookie = await loginCookie();

  for (const contentType of ["text/plain", "application/jsonp"]) {
    let databaseCalls = 0;
    const guardedDb = {
      prepare() {
        databaseCalls++;
        throw new Error("Invalid content types must be rejected before D1 access.");
      }
    };
    const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: "https://botnexa.test",
        "Content-Type": contentType
      },
      body: JSON.stringify({ businessId: "business-2", name: "Blocked" })
    }), { ...admin, BOTNEXA_DB: guardedDb });

    assert.equal(response.status, 415);
    assert.deepEqual(await response.json(), { error: "Content-Type must be application/json." });
    assert.equal(databaseCalls, 0);
  }
});

test("admin profile writes reject malformed JSON and array payloads", async () => {
  const cookie = await loginCookie();
  for (const body of ["{invalid", "[]"]) {
    const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: "https://botnexa.test",
        "Content-Type": "application/json; charset=utf-8"
      },
      body
    }), { ...admin, BOTNEXA_DB: database() });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: body === "[]" ? "Invalid profile format." : "Invalid JSON."
    });
  }
});

test("admin logout rejects missing and foreign Origin without clearing the session cookie", async () => {
  const cookie = await loginCookie();

  for (const origin of [null, "https://attacker.example"]) {
    const headers = { Cookie: cookie };
    if (origin) headers.Origin = origin;
    const response = await worker.fetch(new Request("https://botnexa.test/admin/logout", {
      method: "POST",
      headers
    }), admin);

    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "Request origin is not allowed." });
    assert.equal(response.headers.get("Set-Cookie"), null);
  }
});

test("admin logout clears the hardened session cookie only for same-origin POST", async () => {
  const cookie = await loginCookie();
  const response = await worker.fetch(new Request("https://botnexa.test/admin/logout", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test"
    }
  }), admin);

  assert.equal(response.status, 302);
  assert.equal(response.headers.get("Location"), "/admin/login");
  assert.match(response.headers.get("Set-Cookie") || "", /^bn_admin=;/);
  assert.match(response.headers.get("Set-Cookie") || "", /HttpOnly/);
  assert.match(response.headers.get("Set-Cookie") || "", /Secure/);
  assert.match(response.headers.get("Set-Cookie") || "", /SameSite=Strict/);
  assert.match(response.headers.get("Set-Cookie") || "", /Path=\//);
  assert.match(response.headers.get("Set-Cookie") || "", /Max-Age=0/);
});

test("admin logout rejects non-POST methods", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/admin/logout", {
    method: "GET"
  }), admin);

  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "Method not allowed." });
});

test("Admin dashboard rejects non-GET methods for both route forms", async () => {
  for (const [path, method] of [["/admin", "POST"], ["/admin/", "PATCH"]]) {
    const response = await worker.fetch(new Request("https://botnexa.test" + path, {
      method
    }), admin);

    assert.equal(response.status, 405);
    assert.deepEqual(await response.json(), { error: "Method not allowed." });
  }
});


test("admin can pause and reactivate an existing business", async () => {
  const cookie = await loginCookie();
  const db = database();

  for (const status of ["inactive", "active"]) {
    const response = await worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
      method: "PUT",
      headers: {
        Cookie: cookie,
        Origin: "https://botnexa.test",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ businessId: "business-2", status })
    }), { ...admin, BOTNEXA_DB: db });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      success: true,
      businessId: "business-2",
      status
    });
  }

  assert.equal(db.schemaStatements.filter(query => query.includes("UPDATE businesses SET status = ?")).length, 2);
});

test("business status updates reject missing and foreign Origin before database access", async () => {
  const cookie = await loginCookie();
  let databaseCalls = 0;
  const guardedDb = {
    prepare() {
      databaseCalls++;
      throw new Error("Rejected status changes must not access D1.");
    }
  };

  for (const origin of [null, "https://attacker.example"]) {
    const headers = {
      Cookie: cookie,
      "Content-Type": "application/json"
    };
    if (origin) headers.Origin = origin;
    const response = await worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
      method: "PUT",
      headers,
      body: JSON.stringify({ businessId: "business-2", status: "inactive" })
    }), { ...admin, BOTNEXA_DB: guardedDb });

    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "Request origin is not allowed." });
  }

  assert.equal(databaseCalls, 0);
});

test("business status updates reject unknown businesses and invalid states", async () => {
  const cookie = await loginCookie();

  const invalid = await worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
    method: "PUT",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ businessId: "business-2", status: "deleted" })
  }), { ...admin, BOTNEXA_DB: database() });
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: "Select a business and a valid status." });

  const missing = await worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
    method: "PUT",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ businessId: "missing-business", status: "inactive" })
  }), { ...admin, BOTNEXA_DB: database() });
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "Business not found." });
});


test("conversation deletion requires an authenticated admin session", async () => {
  const response = await worker.fetch(new Request(
    "https://botnexa.test/admin/api/conversations?businessId=business-2&conversationId=conversation-1",
    { method: "DELETE", headers: {
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    }, body: JSON.stringify({
      confirm: true, businessId: "business-2", conversationId: "conversation-1"
    }) }
  ), { ...admin, BOTNEXA_DB: database() });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized." });
});

test("conversation deletion rejects missing and foreign Origin before D1 access", async () => {
  const cookie = await loginCookie();
  let databaseCalls = 0;
  const guardedDb = { prepare() {
    databaseCalls++;
    throw new Error("Rejected deletion must not access D1.");
  }};
  for (const origin of [null, "https://attacker.example"]) {
    const headers = { Cookie: cookie, "Content-Type": "application/json" };
    if (origin) headers.Origin = origin;
    const response = await worker.fetch(new Request(
      "https://botnexa.test/admin/api/conversations?businessId=business-2&conversationId=conversation-1",
      { method: "DELETE", headers, body: JSON.stringify({
        confirm: true, businessId: "business-2", conversationId: "conversation-1"
      }) }
    ), { ...admin, BOTNEXA_DB: guardedDb });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "Request origin is not allowed." });
  }
  assert.equal(databaseCalls, 0);
});

test("conversation deletion requires an explicit matching confirmation before D1 access", async () => {
  const cookie = await loginCookie();
  let databaseCalls = 0;
  const guardedDb = { prepare() {
    databaseCalls++;
    throw new Error("Unconfirmed deletion must not access D1.");
  }};
  const response = await worker.fetch(new Request(
    "https://botnexa.test/admin/api/conversations?businessId=business-2&conversationId=conversation-1",
    { method: "DELETE", headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    }, body: JSON.stringify({
      confirm: false, businessId: "business-2", conversationId: "conversation-1"
    }) }
  ), { ...admin, BOTNEXA_DB: guardedDb });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: "Explicit conversation deletion confirmation is required."
  });
  assert.equal(databaseCalls, 0);
});

test("admin deletes only the selected business conversation and its messages in one D1 batch", async () => {
  const cookie = await loginCookie();
  const statements = [];
  const db = {
    prepare(query) {
      return {
        query,
        args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          if (query.includes("FROM businesses WHERE id = ?")) {
            return this.args[0] === "business-2" ? { id: "business-2" } : null;
          }
          if (query.includes("FROM conversations WHERE id = ? AND business_id = ?")) {
            return this.args[0] === "conversation-1" && this.args[1] === "business-2"
              ? { id: "conversation-1", status: "open", created_at: "2026-12-20 10:00:00" }
              : null;
          }
          return null;
        }
      };
    },
    async batch(items) {
      statements.push(...items);
      return [{ meta: { changes: 2 } }, { meta: { changes: 1 } }];
    }
  };
  const response = await worker.fetch(new Request(
    "https://botnexa.test/admin/api/conversations?businessId=business-2&conversationId=conversation-1",
    { method: "DELETE", headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    }, body: JSON.stringify({
      confirm: true, businessId: "business-2", conversationId: "conversation-1"
    }) }
  ), { ...admin, BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    success: true, deleted: true, conversationId: "conversation-1"
  });
  assert.equal(statements.length, 2);
  assert.match(statements[0].query, /DELETE FROM messages WHERE conversation_id = \? AND business_id = \?/);
  assert.deepEqual(statements[0].args, ["conversation-1", "business-2"]);
  assert.match(statements[1].query, /DELETE FROM conversations WHERE id = \? AND business_id = \?/);
  assert.deepEqual(statements[1].args, ["conversation-1", "business-2"]);
});

test("admin inbox exposes a disabled-until-selected conversation delete control", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/admin", {
    headers: { Cookie: await loginCookie() }
  }), admin);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /id="deleteConversation"[^>]*disabled/);
  assert.match(html, /Permanently delete this conversation and all of its messages/);
});

test("admin inbox deletion UI sends explicit tenant-scoped confirmation to the protected API", async () => {
  const response = await worker.fetch(new Request("https://botnexa.test/admin", {
    headers: { Cookie: await loginCookie() }
  }), admin);
  const html = await response.text();
  assert.match(html, /method:"DELETE"/);
  assert.match(html, /confirm:true,businessId:selectedBusiness,conversationId:id/);
  assert.match(html, /businessId="\+encodeURIComponent\(selectedBusiness\)/);
  assert.match(html, /conversationId="\+encodeURIComponent\(id\)/);
  assert.match(html, /deleteConversationButton\.disabled=false/);
  assert.match(html, /selectedConversationId="";deleteConversationButton\.disabled=true;conversationMessages\.replaceChildren\(\)/);
  assert.match(html, /const requestId=\+\+inboxRequest,selectedBusiness=businessId/);
  assert.match(html, /backToConversations\"\)\.addEventListener\(\"click\",\(\)=>\{\+\+inboxRequest/);
  assert.match(html, /requestId!==inboxRequest\|\|businessId!==selectedBusiness/);
  assert.match(html, /\+\+inboxRequest;selectedConversationId="";deleteConversationButton\.disabled=true/);
  assert.match(html, /if\(selectedConversationId===id\)\{\s*selectedConversationId="";deleteConversationButton\.disabled=true/);
  assert.match(html, /if\(businessId===selectedBusiness\)\{inboxStatus\.textContent=error\.message\|\|"Could not delete conversation\.";if\(selectedConversationId===id\)deleteConversationButton\.disabled=false;\}/);
  assert.match(html, /catch\(error\)\{if\(businessId===selectedBusiness\)inboxStatus\.textContent=error\.message\|\|"Could not export conversations\.";\}/);
  assert.match(html, /let profileRequest=0/);
  assert.match(html, /const requestId=\+\+profileRequest/);
  assert.match(html, /requestId!==profileRequest\|\|businessId!==selectedBusiness/);
  assert.match(html, /if\(requestId===profileRequest&&businessId===selectedBusiness\)\{statusEl\.textContent=e\.message/);
});

test("conversation deletion rejects unsupported methods", async () => {
  const response = await worker.fetch(new Request(
    "https://botnexa.test/admin/api/conversations?businessId=business-2&conversationId=conversation-1",
    { method: "POST" }
  ), admin);
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "Method not allowed." });
});


test("admin profile reads return a controlled 503 when D1 is unavailable", async () => {
  const cookie = await loginCookie();
  const unavailableDb = {
    prepare() { throw new Error("D1 unavailable"); }
  };
  const response = await worker.fetch(new Request(
    "https://botnexa.test/admin/api/profile?businessId=business-2",
    { headers: { Cookie: cookie } }
  ), { ...admin, BOTNEXA_DB: unavailableDb });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "The profile could not be processed. Please try again."
  });
});

test("admin profile writes return a controlled 503 when the business lookup fails", async () => {
  const cookie = await loginCookie();
  const unavailableDb = {
    prepare() { throw new Error("D1 unavailable"); }
  };
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/profile", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ businessId: "business-2", name: "Second Business" })
  }), { ...admin, BOTNEXA_DB: unavailableDb });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Business profile could not be saved. Please try again."
  });
});


test("business status lookup failures return a controlled 503", async () => {
  const cookie = await loginCookie();
  const unavailableDb = { prepare() { throw new Error("D1 unavailable"); } };
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
    method: "PUT",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ businessId: "business-2", status: "inactive" })
  }), { ...admin, BOTNEXA_DB: unavailableDb });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Business status could not be updated. Please try again."
  });
});

test("business status write failures return a controlled 503", async () => {
  const cookie = await loginCookie();
  const db = {
    prepare(query) {
      return {
        bind() { return this; },
        async first() { return { id: "business-2" }; },
        async run() { throw new Error("D1 unavailable"); }
      };
    }
  };
  const response = await worker.fetch(new Request("https://botnexa.test/admin/api/businesses", {
    method: "PUT",
    headers: {
      Cookie: cookie,
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ businessId: "business-2", status: "inactive" })
  }), { ...admin, BOTNEXA_DB: db });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Business status could not be updated. Please try again."
  });
});


test("all legacy business-admin read and write routes reject unauthenticated requests before D1 access", async () => {
  const routes = [
    ["GET", "/admin/api/profile?businessId=business-2"],
    ["POST", "/admin/api/profile"],
    ["GET", "/admin/api/conversations?businessId=business-2"],
    ["DELETE", "/admin/api/conversations?businessId=business-2&conversationId=conversation-1"],
    ["POST", "/admin/api/businesses"],
    ["PUT", "/admin/api/businesses"]
  ];

  for (const [method, path] of routes) {
    let databaseCalls = 0;
    const guardedDb = {
      prepare() {
        databaseCalls++;
        throw new Error("Unauthenticated legacy admin requests must not access D1.");
      },
      batch() {
        databaseCalls++;
        throw new Error("Unauthenticated legacy admin requests must not access D1.");
      }
    };
    const headers = method === "GET" ? {} : {
      Origin: "https://botnexa.test",
      "Content-Type": "application/json"
    };
    const response = await worker.fetch(new Request("https://botnexa.test" + path, {
      method,
      headers,
      body: method === "GET" ? undefined : JSON.stringify({
        businessId: "business-2",
        conversationId: "conversation-1",
        confirm: true,
        name: "Unauthorized change",
        status: "inactive"
      })
    }), { ...admin, BOTNEXA_DB: guardedDb });

    assert.equal(response.status, 401, `${method} ${path} must require an admin session`);
    assert.deepEqual(await response.json(), { error: "Unauthorized." });
    assert.equal(databaseCalls, 0, `${method} ${path} must reject before D1 access`);
  }
});
