import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const workerPath = new URL("../worker.js", import.meta.url);
const accountSecurityUrl = new URL("../account-security.js", import.meta.url).href;
const aiStudioApiUrl = new URL("../ai-studio-api.js", import.meta.url).href;
const workersAiProviderUrl = new URL("../workers-ai-provider.js", import.meta.url).href;
const source = (await readFile(workerPath, "utf8"))
  .replace('from "./account-security.js"', `from "${accountSecurityUrl}"`)
  .replace('from "./ai-studio-api.js"', `from "${aiStudioApiUrl}"`)
  .replace('from "./workers-ai-provider.js"', `from "${workersAiProviderUrl}"`);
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
