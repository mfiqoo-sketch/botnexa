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

test("Workers AI native non-stream response is normalized to the chat completion shape", async () => {
  const env = { AI: { async run() { return { response: "Native Workers AI reply" }; } } };
  const response = await runWorkersAi(env, {
    system: "System rules",
    messages: [{ role: "user", content: "Hello" }],
    stream: false
  });
  const payload = await response.json();
  assert.equal(payload.choices[0].message.role, "assistant");
  assert.equal(payload.choices[0].message.content, "Native Workers AI reply");
});

test("Workers AI rejects an upstream error or unsupported non-stream shape", async () => {
  const errorEnv = { AI: { async run() { return { error: "quota exceeded" }; } } };
  await assert.rejects(
    runWorkersAi(errorEnv, { system: "System", messages: [{ role: "user", content: "Hi" }] }),
    /invalid response/
  );
  const unsupportedEnv = { AI: { async run() { return { result: "not a chat response" }; } } };
  await assert.rejects(
    runWorkersAi(unsupportedEnv, { system: "System", messages: [{ role: "user", content: "Hi" }] }),
    /unsupported response shape/
  );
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
      controller.enqueue(new TextEncoder().encode('data: {"response":"Hello "}\n\n'));
      controller.enqueue(new TextEncoder().encode('data: {"response":"there"}\n\n'));
      controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
      controller.close();
    }
  });
  const normalized = normalizeWorkersAiStream(source);
  const output = await new Response(normalized).text();
  assert.match(output, /"content":"Hello "/);
  assert.match(output, /"content":"there"/);
  assert.match(output, /data: \[DONE\]/);
});

test("native Workers AI stream rejects a missing completion marker", async () => {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"response":"partial"}\n\n'));
      controller.close();
    }
  });
  await assert.rejects(
    new Response(normalizeWorkersAiStream(source)).text(),
    /ended before its completion marker/
  );
});

test("native Workers AI SSE packets split across transport chunks are reassembled", async () => {
  const encoder = new TextEncoder();
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('data: {"response":"split '));
      controller.enqueue(encoder.encode('packet"}\r\n\r\ndata: [DONE]\r\n\r\n'));
      controller.close();
    }
  });
  const output = await new Response(normalizeWorkersAiStream(source)).text();
  assert.match(output, /"content":"split packet"/);
  assert.match(output, /data: \[DONE\]/);
});

test("Workers AI stream errors propagate instead of being reported as a completed stream", async () => {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"response":"partial"}\n\n'));
      controller.enqueue(new TextEncoder().encode('data: {"error":{"message":"upstream failed"}}\n\n'));
      controller.close();
    }
  });
  const normalized = normalizeWorkersAiStream(source);
  await assert.rejects(new Response(normalized).text(), /Workers AI stream reported an error/);
});

test("malformed Workers AI stream event data fails and cancels the upstream stream", async () => {
  let upstreamCancelled = false;
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("data: {not-json}\n\n"));
    },
    cancel() {
      upstreamCancelled = true;
    }
  });
  await assert.rejects(
    new Response(normalizeWorkersAiStream(source)).text(),
    /malformed event data/
  );
  assert.equal(upstreamCancelled, true);
});

test("downstream cancellation cancels a pending upstream Workers AI read", async () => {
  let upstreamCancelled = false;
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"response":"first chunk"}\n\n'));
    },
    cancel() {
      upstreamCancelled = true;
    }
  });
  const reader = normalizeWorkersAiStream(source).getReader();
  const first = await reader.read();
  assert.equal(first.done, false);
  assert.match(new TextDecoder().decode(first.value), /first chunk/);
  await reader.cancel("client disconnected");
  assert.equal(upstreamCancelled, true);
});

test("unsupported Workers AI stream event shapes fail closed", async () => {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: "unexpected"\n\n'));
      controller.close();
    }
  });
  await assert.rejects(
    new Response(normalizeWorkersAiStream(source)).text(),
    /unsupported event shape/
  );
});

test("Workers AI rejects unknown JSON object packets instead of silently skipping them", async () => {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"unexpected":"shape"}\n\n'));
      controller.close();
    }
  });
  await assert.rejects(
    new Response(normalizeWorkersAiStream(source)).text(),
    /unsupported event shape/
  );
});

test("Workers AI accepts valid metadata-only OpenAI stream chunks", async () => {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n'));
      controller.enqueue(new TextEncoder().encode('data: {"choices":[],"usage":{"total_tokens":2}}\n\n'));
      controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
      controller.close();
    }
  });
  const output = await new Response(normalizeWorkersAiStream(source)).text();
  assert.match(output, /data: \[DONE\]/);
  assert.doesNotMatch(output, /"content"/);
});
