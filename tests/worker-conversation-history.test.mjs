import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const workerPath = new URL("../worker.js", import.meta.url);
const conversationControlMigrationPath = new URL("../conversation-control-migration.sql", import.meta.url);
const accountSecurityUrl = new URL("../account-security.js", import.meta.url).href;
const aiStudioApiUrl = new URL("../ai-studio-api.js", import.meta.url).href;
const workersAiProviderUrl = new URL("../workers-ai-provider.js", import.meta.url).href;
const websiteScanUrl = new URL("../website-scan.js", import.meta.url).href;
const welcomeSource = await readFile(new URL("../welcome.html", import.meta.url), "utf8");
const source = (await readFile(workerPath, "utf8"))
  .replace('from "./account-security.js"', `from "${accountSecurityUrl}"`)
  .replace('from "./ai-studio-api.js"', `from "${aiStudioApiUrl}"`)
  .replace('from "./workers-ai-provider.js"', `from "${workersAiProviderUrl}"`)
  .replace('from "./website-scan.js"', `from "${websiteScanUrl}"`);
const worker = (await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))).default;

function request(body) {
  return new Request("https://botnexa.test/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "CF-Connecting-IP": "203.0.113.20"
    },
    body: JSON.stringify(body)
  });
}

function baseEnv(db, aiRun) {
  return {
    AI_PROVIDER: "workers-ai",
    AI: { run: aiRun },
    BOTNEXA_CHAT_LIMITER: { async limit() { return { success: true }; } },
    BOTNEXA_DB: db
  };
}

const { hashSessionToken } = await import(accountSecurityUrl);

async function accountControlRequest(action, role = "owner", expectedVersion = 0, batchChanges = 1, businessActive = true, conversationStatus = "open") {
  const token = "A".repeat(43);
  const tokenHash = await hashSessionToken(token);
  let batchStatements = [];
  const now = Date.now();
  const db = {
    prepare(sql) {
      return {
        sql,
        bind(...values) {
          return {
            sql,
            async first() {
              if (sql.includes("FROM account_sessions s JOIN users")) {
                return {
                  user_id: "user-1", created_at: now - 1000, expires_at: now + 60000,
                  revoked_at: null, user_status: "active", email_verified_at: now - 2000
                };
              }
              if (sql.includes("FROM business_memberships")) {
                return { user_id: "user-1", business_id: "business-1", role };
              }
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) {
                return businessActive ? { id: "business-1" } : null;
              }
              if (sql.includes("FROM conversations WHERE id = ?")) return { id: "conversation-1", status: conversationStatus };
              if (sql.includes("FROM conversation_control WHERE conversation_id")) {
                return { owner: "human", version: 2, handoffReason: "support", updatedAt: "2027-01-02T00:00:00.000Z" };
              }
              return null;
            },
            async all() { return { results: [] }; },
            async run() { return { meta: { changes: 1 } }; }
          };
        }
      };
    },
    async batch(statements) {
      batchStatements = statements;
      return statements.map(() => ({ meta: { changes: batchChanges } }));
    }
  };
  const response = await worker.fetch(new Request(
    "https://botnexa.test/account/businesses/business-1/conversations/conversation-1/control",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "https://botnexa.test",
        "Cookie": "bn_account=" + token
      },
      body: JSON.stringify({ action, expectedVersion, reason: "Customer requested a human agent" })
    }
  ), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  return { response, batchStatements, tokenHash };
}

test("account conversation list is restricted to the authenticated business membership", async () => {
  const token = "B".repeat(43);
  const now = Date.now();
  let listSql = "";
  const db = {
    prepare(sql) {
      return {
        sql,
        bind(...values) {
          return {
            async first() {
              if (sql.includes("FROM account_sessions s JOIN users")) {
                return {
                  user_id: "user-1", created_at: now - 1000, expires_at: now + 60000,
                  revoked_at: null, user_status: "active", email_verified_at: now - 2000
                };
              }
              if (sql.includes("FROM business_memberships")) {
                return { user_id: "user-1", business_id: "business-1", role: "staff" };
              }
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) {
                return { id: "business-1" };
              }
              return null;
            },
            async all() {
              if (sql.includes("FROM conversations c WHERE c.business_id")) {
                listSql = sql;
                assert.deepEqual(values, ["business-1"]);
                return { results: [{ id: "conversation-1", status: "open", lastMessage: "Hello", lastMessageRole: "user" }] };
              }
              return { results: [] };
            }
          };
        }
      };
    }
  };
  const response = await worker.fetch(new Request(
    "https://botnexa.test/account/businesses/business-1/conversations",
    { method: "GET", headers: { "Cookie": "bn_account=" + token } }
  ), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.role, "staff");
  assert.equal(payload.conversations[0].id, "conversation-1");
  assert.match(listSql, /WHERE c\.business_id = \?/);
  assert.match(listSql, /m\.business_id = c\.business_id/);
});

test("conversation control read includes tenant-scoped audit history", async () => {
  const token = "D".repeat(43);
  const now = Date.now();
  let eventSql = "";
  const db = {
    prepare(sql) {
      return {
        sql,
        bind(...values) {
          return {
            async first() {
              if (sql.includes("FROM account_sessions s JOIN users")) {
                return {
                  user_id: "user-1", created_at: now - 1000, expires_at: now + 60000,
                  revoked_at: null, user_status: "active", email_verified_at: now - 2000
                };
              }
              if (sql.includes("FROM business_memberships")) {
                return { user_id: "user-1", business_id: "business-1", role: "staff" };
              }
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) return { id: "business-1" };
              if (sql.includes("FROM conversations WHERE id = ? AND business_id = ?")) {
                return { id: "conversation-1", status: "open" };
              }
              if (sql.includes("FROM conversation_control WHERE conversation_id")) {
                return { owner: "human", assignedAgentId: null, version: 3, handoffReason: "support", updatedAt: "2027-01-02T00:00:00Z" };
              }
              return null;
            },
            async all() {
              if (sql.includes("FROM conversation_control_events")) {
                eventSql = sql;
                assert.deepEqual(values, ["conversation-1", "business-1"]);
                return { results: [{ id: "event-1", actorType: "admin", eventType: "taken_over" }] };
              }
              return { results: [] };
            }
          };
        }
      };
    }
  };
  const response = await worker.fetch(new Request(
    "https://botnexa.test/account/businesses/business-1/conversations/conversation-1/control",
    { method: "GET", headers: { "Cookie": "bn_account=" + token } }
  ), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.control.owner, "human");
  assert.equal(payload.control.version, 3);
  assert.equal(payload.events[0].eventType, "taken_over");
  assert.match(eventSql, /conversation_id = \? AND business_id = \?/);
  assert.match(eventSql, /LIMIT 20/);
});

test("account conversation message history is tenant-scoped and bounded", async () => {
  const token = "C".repeat(43);
  const now = Date.now();
  let messageSql = "";
  const db = {
    prepare(sql) {
      return {
        sql,
        bind(...values) {
          return {
            async first() {
              if (sql.includes("FROM account_sessions s JOIN users")) {
                return {
                  user_id: "user-1", created_at: now - 1000, expires_at: now + 60000,
                  revoked_at: null, user_status: "active", email_verified_at: now - 2000
                };
              }
              if (sql.includes("FROM business_memberships")) {
                return { user_id: "user-1", business_id: "business-1", role: "owner" };
              }
              if (sql.includes("FROM businesses WHERE id = ? AND status = 'active'")) {
                return { id: "business-1" };
              }
              if (sql.includes("FROM conversations WHERE id = ? AND business_id = ?")) {
                assert.deepEqual(values, ["conversation-1", "business-1"]);
                return { id: "conversation-1", status: "open", createdAt: "2027-01-02T00:00:00Z" };
              }
              return null;
            },
            async all() {
              if (sql.includes("FROM messages WHERE conversation_id = ? AND business_id = ?")) {
                messageSql = sql;
                assert.deepEqual(values, ["conversation-1", "business-1"]);
                return { results: [{ id: "message-1", role: "user", content: "Hello" }] };
              }
              return { results: [] };
            }
          };
        }
      };
    }
  };
  const response = await worker.fetch(new Request(
    "https://botnexa.test/account/businesses/business-1/conversations/conversation-1/messages",
    { method: "GET", headers: { "Cookie": "bn_account=" + token } }
  ), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.conversation.id, "conversation-1");
  assert.equal(payload.messages[0].content, "Hello");
  assert.match(messageSql, /ORDER BY created_at DESC, rowid DESC LIMIT 200/);
  assert.match(messageSql, /\) ORDER BY created_at ASC, rowid ASC/);
  assert.match(messageSql, /conversation_id = \? AND business_id = \?/);
});

test("owner takeover uses versioned compare-and-swap and writes an audit event in one D1 batch", async () => {
  const { response, batchStatements } = await accountControlRequest("takeover", "owner", 0);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.control.owner, "human");
  assert.equal(payload.control.version, 1);
  assert.equal(batchStatements.length, 2);
  assert.match(batchStatements[0].sql, /WHERE \? = 0 ON CONFLICT\(conversation_id\)/);
  assert.match(batchStatements[0].sql, /version = conversation_control\.version \+ 1/);
  assert.match(batchStatements[1].sql, /INSERT INTO conversation_control_events/);
  assert.match(batchStatements[1].sql, /version = \?/);
});

test("inactive businesses cannot be taken over through the account inbox", async () => {
  const { response, batchStatements } = await accountControlRequest("takeover", "owner", 0, 1, false);
  assert.equal(response.status, 404);
  assert.equal(batchStatements.length, 0);
});

test("closed conversations cannot be taken over or resumed", async () => {
  const { response, batchStatements } = await accountControlRequest("takeover", "owner", 0, 1, true, "closed");
  assert.equal(response.status, 409);
  assert.equal(batchStatements.length, 0);
});

test("staff cannot perform conversation takeover", async () => {
  const { response, batchStatements } = await accountControlRequest("takeover", "staff", 0);
  assert.equal(response.status, 403);
  assert.equal(batchStatements.length, 0);
});

test("admin can resume a human-owned conversation using its current version", async () => {
  const { response, batchStatements } = await accountControlRequest("resume", "admin", 1);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.control.owner, "assistant");
  assert.equal(payload.control.version, 2);
  assert.match(batchStatements[0].sql, /owner = 'human'/);
});

test("stale conversation-control version returns a conflict", async () => {
  const { response, batchStatements } = await accountControlRequest("resume", "admin", 1, 0);
  assert.equal(response.status, 409);
  assert.equal(batchStatements.length, 2);
});

test("account conversation control is read-only", async () => {
  let databaseCalls = 0;
  const db = { prepare() { databaseCalls++; throw new Error("database must not be accessed"); } };
  const response = await worker.fetch(new Request(
    "https://botnexa.test/account/businesses/business-1/conversations/conversation-1/control",
    { method: "PUT" }
  ), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 405);
  assert.equal(databaseCalls, 0);
});

test("account conversation control denies requests without an authenticated membership", async () => {
  const db = { prepare() { throw new Error("missing session must be rejected before database lookup"); } };
  const response = await worker.fetch(new Request(
    "https://botnexa.test/account/businesses/business-1/conversations/conversation-1/control",
    { method: "GET" }
  ), { ACCOUNT_AUTH_ENABLED: "true", BOTNEXA_DB: db });
  assert.equal(response.status, 403);
});

test("website chat preserves and explains JSON and streamed handoff responses", () => {
  assert.match(welcomeSource, /response\.status===409&&data\.handoff===true/);
  assert.match(welcomeSource, /if\(data\.conversationId\)conversationId=data\.conversationId;\s*saveChat\(\);/);
  assert.match(welcomeSource, /streamHandoff=event\.handoff===true/);
  assert.match(welcomeSource, /if\(streamHandoff\)\{\s*saveChat\(\);/);
});

test("conversation ownership gate remains disabled unless explicitly enabled", async () => {
  let controlReads = 0;
  let aiCalls = 0;
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              if (sql.includes("site_settings")) return null;
              if (sql.includes("FROM businesses")) return { id: "business-1", name: "Example Business" };
              if (sql.includes("FROM business_profiles")) return null;
              if (sql.includes("FROM conversations WHERE id =")) return { id: "conversation-1", status: "open" };
              if (sql.includes("FROM conversation_control")) {
                controlReads++;
                return { owner: "human" };
              }
              return null;
            },
            async all() { return { results: [] }; }
          };
        }
      };
    },
    async batch(statements) { return statements.map(() => ({ meta: { changes: 1 } })); }
  };
  const response = await worker.fetch(request({
    businessId: "business-1",
    conversationId: "conversation-1",
    messages: [{ role: "user", content: "Hello" }]
  }), baseEnv(db, async () => {
    aiCalls++;
    return { response: "The default-off gate leaves existing business chat unchanged." };
  }));
  assert.equal(response.status, 200);
  assert.equal(aiCalls, 1);
  assert.equal(controlReads, 0);
});

test("human-owned conversations stop before invoking the AI provider", async () => {
  let aiCalls = 0;
  let savedMessages = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            sql,
            values,
            async first() {
              if (sql.includes("site_settings")) return null;
              if (sql.includes("FROM businesses")) return { id: "business-1", name: "Example Business" };
              if (sql.includes("FROM business_profiles")) return null;
              if (sql.includes("FROM conversations WHERE id =")) return { id: "conversation-1" };
              if (sql.includes("FROM conversation_control")) return { owner: "human" };
              return null;
            },
            async all() { return { results: [] }; }
          };
        }
      };
    },
    async batch(statements) { savedMessages = statements; return statements.map(() => ({ meta: { changes: 1 } })); }
  };
  const response = await worker.fetch(request({
    businessId: "business-1",
    conversationId: "conversation-1",
    messages: [{ role: "user", content: "I need help." }]
  }), {
    ...baseEnv(db, async () => { aiCalls++; return { response: "Should not run" }; }),
    CONVERSATION_CONTROL_ENABLED: "true"
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).handoff, true);
  assert.equal(aiCalls, 0);
  assert.equal(savedMessages.length, 1);
  assert.match(savedMessages[0].sql, /INSERT INTO messages/);
  assert.deepEqual(savedMessages[0].values.slice(3), ["user", "I need help."]);
});

test("takeover after persistence suppresses delivery and removes the undelivered assistant message", async () => {
  let controlReads = 0;
  let deletedAssistantMessage = false;
  let persistedStatements = [];
  const db = {
    prepare(sql) {
      return {
        sql,
        bind(...values) {
          return {
            async first() {
              if (sql.includes("site_settings")) return null;
              if (sql.includes("FROM businesses")) return { id: "business-1", name: "Example Business" };
              if (sql.includes("FROM business_profiles")) return null;
              if (sql.includes("FROM conversations WHERE id =")) return { id: "conversation-1" };
              if (sql.includes("FROM conversation_control")) {
                controlReads++;
                return { owner: controlReads >= 3 ? "human" : "assistant" };
              }
              return null;
            },
            async all() { return { results: [] }; },
            async run() {
              if (sql.includes("DELETE FROM messages")) deletedAssistantMessage = true;
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    },
    async batch(statements) {
      persistedStatements = statements;
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
  const response = await worker.fetch(request({
    businessId: "business-1",
    conversationId: "conversation-1",
    messages: [{ role: "user", content: "Please answer." }]
  }), {
    ...baseEnv(db, async () => ({ response: "An answer that must not be delivered" })),
    CONVERSATION_CONTROL_ENABLED: "true"
  });
  assert.equal(response.status, 409);
  assert.equal(controlReads, 3);
  assert.equal(persistedStatements.length, 2);
  assert.equal(deletedAssistantMessage, true);
});

test("takeover during AI generation persists the customer message but not the assistant reply", async () => {
  let aiCalls = 0;
  let controlReads = 0;
  let batchCalls = 0;
  let persistedStatements = [];
  let generationFinished = false;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            values,
            async first() {
              if (sql.includes("site_settings")) return null;
              if (sql.includes("FROM businesses")) return { id: "business-1", name: "Example Business" };
              if (sql.includes("FROM business_profiles")) return null;
              if (sql.includes("FROM conversations WHERE id =")) return { id: "conversation-1", status: "open" };
              if (sql.includes("FROM conversation_control")) {
                controlReads++;
                return { owner: generationFinished ? "human" : "assistant" };
              }
              return null;
            },
            async all() { return { results: [] }; }
          };
        }
      };
    },
    async batch(statements) { batchCalls++; persistedStatements = statements; return statements.map(() => ({ meta: { changes: 1 } })); }
  };
  const response = await worker.fetch(request({
    businessId: "business-1",
    conversationId: "conversation-1",
    messages: [{ role: "user", content: "Please help." }]
  }), {
    ...baseEnv(db, async () => {
      aiCalls++;
      generationFinished = true;
      return { response: "This must not be saved or delivered." };
    }),
    CONVERSATION_CONTROL_ENABLED: "true"
  });
  assert.equal(response.status, 409);
  assert.equal(aiCalls, 1);
  assert.equal(controlReads, 2);
  assert.equal(batchCalls, 1);
  assert.equal(persistedStatements.length, 1);
  assert.deepEqual(persistedStatements[0].values.slice(3), ["user", "Please help."]);
});

test("business conversation D1 read failures return a controlled 503 without calling AI", async () => {
  let aiCalls = 0;
  const db = {
    prepare(sql) {
      return {
        async first() {
          if (sql.includes("site_settings")) return null;
          if (sql.includes("FROM businesses")) throw new Error("simulated D1 read failure");
          return null;
        },
        async all() { return { results: [] }; }
      };
    }
  };
  const response = await worker.fetch(request({
    businessId: "business-1",
    messages: [{ role: "user", content: "Hello" }]
  }), baseEnv(db, async () => { aiCalls++; return { response: "Should not run" }; }));

  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /history is temporarily unavailable/i);
  assert.equal(aiCalls, 0);
});

test("business chat rebuilds model history from tenant-scoped D1 and persists the successful turn", async () => {
  let modelMessages;
  let batchStatements;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              if (sql.includes("site_settings")) return null;
              if (sql.includes("FROM businesses")) return { id: "business-1", name: "Example Business" };
              if (sql.includes("FROM business_profiles")) return {
                description: "Local service",
                services: "Repair",
                pricing: "",
                faq: "",
                contact: "",
                instructions: ""
              };
              if (sql.includes("FROM conversations")) return { id: "conversation-1" };
              return null;
            },
            async all() {
              if (sql.includes("FROM business_services")) throw new Error("optional migration absent");
              if (sql.includes("FROM messages")) return { results: [
                { role: "assistant", content: "Previous answer" },
                { role: "user", content: "Previous question" }
              ] };
              return { results: [] };
            },
            async run() { return { meta: { changes: 1 } }; }
          };
        },
        async first() {
          if (sql.includes("site_settings")) return null;
          return null;
        },
        async all() { return { results: [] }; }
      };
    },
    async batch(statements) {
      batchStatements = statements;
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
  const env = baseEnv(db, async (_model, options) => {
    modelMessages = options.messages;
    return { response: "A saved answer" };
  });
  const response = await worker.fetch(request({
    businessId: "business-1",
    conversationId: "conversation-1",
    messages: [
      { role: "user", content: "Browser-supplied stale history must be ignored" },
      { role: "assistant", content: "Untrusted browser answer" },
      { role: "user", content: "Latest customer question" }
    ]
  }), env);

  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.conversationId, "conversation-1");
  assert.equal(payload.reply, "A saved answer");
  assert.deepEqual(modelMessages.slice(1), [
    { role: "user", content: "Previous question" },
    { role: "assistant", content: "Previous answer" },
    { role: "user", content: "Latest customer question" }
  ]);
  assert.equal(batchStatements.length, 2);
});

test("non-stream business chat returns 503 when the atomic D1 turn batch fails", async () => {
  let batchCalls = 0;
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              if (sql.includes("FROM businesses")) return { id: "business-1", name: "Example Business" };
              if (sql.includes("FROM business_profiles")) return null;
              return null;
            },
            async all() { return { results: [] }; }
          };
        },
        async first() { return null; },
        async all() { return { results: [] }; }
      };
    },
    async batch() {
      batchCalls++;
      throw new Error("simulated atomic D1 batch failure");
    }
  };
  const response = await worker.fetch(request({
    businessId: "business-1",
    messages: [{ role: "user", content: "Please help" }]
  }), baseEnv(db, async () => ({ response: "This answer must not be reported as saved." })));

  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /could not be saved/i);
  assert.equal(batchCalls, 1);
});

test("streaming business chat emits an error and never a done event when D1 persistence fails", async () => {
  let batchCalls = 0;
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              if (sql.includes("FROM businesses")) return { id: "business-1", name: "Example Business" };
              if (sql.includes("FROM business_profiles")) return null;
              return null;
            },
            async all() { return { results: [] }; }
          };
        },
        async first() { return null; },
        async all() { return { results: [] }; }
      };
    },
    async batch() {
      batchCalls++;
      throw new Error("simulated atomic D1 batch failure");
    }
  };
  const providerStream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"response":"A useful answer"}\n\ndata: [DONE]\n\n'));
      controller.close();
    }
  });
  const response = await worker.fetch(request({
    businessId: "business-1",
    stream: true,
    messages: [{ role: "user", content: "Please help" }]
  }), baseEnv(db, async () => providerStream));

  assert.equal(response.status, 200);
  const events = (await response.text()).split("\n\n")
    .filter(Boolean)
    .map(block => JSON.parse(block.replace(/^data:\s*/, "")));
  assert.equal(batchCalls, 1);
  assert.equal(events.some(event => event.type === "delta"), false,
    "business reply text must stay buffered when persistence fails");
  assert.ok(events.some(event => event.type === "error"));
  assert.equal(events.some(event => event.type === "done"), false);
});

test("malformed non-empty AI stream events fail closed instead of being silently skipped", () => {
  assert.match(source, /catch \{\s*throw new Error\("Malformed AI stream event"\);\s*\}/);
});


test("unknown JSON AI stream packet objects fail closed", () => {
  assert.match(source, /throw new Error\("Unsupported AI stream event shape"\)/);
  assert.match(source, /throw new Error\("Invalid AI stream delta content"\)/);
});


test("unknown JSON provider packets emit an error and are never persisted as a completed turn", async () => {
  let batchCalls = 0;
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              if (sql.includes("FROM businesses")) return { id: "business-1", name: "Example Business" };
              if (sql.includes("FROM business_profiles")) return null;
              return null;
            },
            async all() { return { results: [] }; }
          };
        },
        async first() { return null; },
        async all() { return { results: [] }; }
      };
    },
    async batch() {
      batchCalls++;
      return [];
    }
  };
  const providerStream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"unexpected":"shape"}\n\ndata: [DONE]\n\n'));
      controller.close();
    }
  });
  const response = await worker.fetch(request({
    businessId: "business-1",
    stream: true,
    messages: [{ role: "user", content: "Please help" }]
  }), baseEnv(db, async () => providerStream));

  const events = (await response.text()).split("\n\n")
    .filter(Boolean)
    .map(block => JSON.parse(block.replace(/^data:\s*/, "")));
  assert.equal(batchCalls, 0);
  assert.ok(events.some(event => event.type === "error"));
  assert.equal(events.some(event => event.type === "done"), false);
});


test("business streaming releases one buffered reply only after successful D1 persistence", async () => {
  let persisted = false;
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              if (sql.includes("FROM businesses")) return { id: "business-1", name: "Example Business" };
              if (sql.includes("FROM business_profiles")) return null;
              return null;
            },
            async all() { return { results: [] }; }
          };
        },
        async first() { return null; },
        async all() { return { results: [] }; }
      };
    },
    async batch(statements) {
      persisted = true;
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
  const providerStream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(
        'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n' +
        'data: {"choices":[{"delta":{"content":"customer"}}]}\n\n' +
        'data: [DONE]\n\n'
      ));
      controller.close();
    }
  });
  const response = await worker.fetch(request({
    businessId: "business-1",
    stream: true,
    messages: [{ role: "user", content: "Please help" }]
  }), baseEnv(db, async () => providerStream));

  const events = (await response.text()).split("\n\n")
    .filter(Boolean)
    .map(block => JSON.parse(block.replace(/^data:\s*/, "")));
  assert.equal(persisted, true);
  assert.deepEqual(events.map(event => event.type), ["delta", "done"]);
  assert.equal(events[0].text, "Hello customer");
});


test("conversation control and audit events enforce the exact tenant conversation pair", async () => {
  const migration = await readFile(conversationControlMigrationPath, "utf8");
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_id_business\s+ON conversations\(id, business_id\)/i);
  assert.equal((migration.match(/FOREIGN KEY \(conversation_id, business_id\)\s+REFERENCES conversations\(id, business_id\) ON DELETE CASCADE/gi) || []).length, 2,
    "both control state and audit events must reference the composite tenant key");
  assert.doesNotMatch(migration, /FOREIGN KEY \(conversation_id\) REFERENCES conversations\(id\) ON DELETE CASCADE/i,
    "a conversation-only foreign key would not bind the tenant identifier");
});
