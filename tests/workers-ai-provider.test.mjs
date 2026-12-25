import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WORKERS_AI_MODEL,
  buildWorkersAiMessages,
  runWorkersAi,
  normalizeWorkersAiStream
} from "../workers-ai-provider.js";

test("Workers AI defaults to the free-plan compatible GLM 4.7 Flash model", () => {
  assert.equal(DEFAULT_WORKERS_AI_MODEL, "@cf/zai-org/glm-4.7-flash");
});

test("system prompt is placed first and conversation history is preserved", () => {
  const messages = [
    { role: "user", content: "Hello" },
    { role: "assistant", content: "Hi" },
    { role: "user", content: "Continue" }
  ];
  assert.deepEqual(buildWorkersAiMessages("System rules", messages), [
    { role: "system", content: "System rules" },
    ...messages
  ]);
});

test("Workers AI uses the configured model and sends the full conversation", async () => {
  let call;
  const env = {
    WORKERS_AI_MODEL: "@cf/example/test-model",
    AI: { async run(model, options) {
      call = { model, options };
      return { choices: [{ message: { content: "Hello back" } }] };
    } }
  };
  const response = await runWorkersAi(env, {
    system: "System rules",
    messages: [{ role: "user", content: "Hello" }],
    stream: false,
    maxTokens: 300
  });
  assert.equal(response.status, 200);
  assert.equal(call.model, "@cf/example/test-model");
  assert.equal(call.options.max_tokens, 300);
  assert.equal(call.options.stream, false);
  assert.deepEqual(call.options.messages, [
    { role: "system", content: "System rules" },
    { role: "user", content: "Hello" }
  ]);
  assert.match((await response.json()).choices[0].message.content, /Hello back/);
});

test("Workers AI streaming response remains an SSE response", async () => {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n'));
      controller.close();
    }
  });
  const env = { AI: { async run(_model, options) {
    assert.equal(options.stream, true);
    return source;
  } } };
  const response = await runWorkersAi(env, {
    system: "System rules",
    messages: [{ role: "user", content: "Hi" }],
    stream: true
  });
  assert.equal(response.headers.get("content-type"), "text/event-stream; charset=utf-8");
  assert.match(await response.text(), /data: \[DONE\]/);
});

test("Workers AI fails closed when its binding is missing", async () => {
  await assert.rejects(
    runWorkersAi({}, { system: "System", messages: [{ role: "user", content: "Hi" }] }),
    /binding is unavailable/
  );
});

test("Workers AI rejects a missing system prompt or empty history", () => {
  assert.throws(() => buildWorkersAiMessages("", [{ role: "user", content: "Hi" }]), /system prompt/);
  assert.throws(() => buildWorkersAiMessages("System", []), /conversation message/);
});

test("native Workers AI response stream is normalized to the existing OpenAI SSE packet shape", async () => {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"response":"Hello "}\\n\\n'));
      controller.enqueue(new TextEncoder().encode('data: {"response":"there"}\\n\\n'));
      controller.close();
    }
  });
  const normalized = normalizeWorkersAiStream(source);
  const output = await new Response(normalized).text();
  assert.match(output, /"content":"Hello "/);
  assert.match(output, /"content":"there"/);
  assert.match(output, /data: \\[DONE\\]/);
});
