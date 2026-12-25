export const DEFAULT_WORKERS_AI_MODEL = "@cf/zai-org/glm-4.7-flash";

export function buildWorkersAiMessages(system, messages) {
  if (typeof system !== "string" || !system.trim()) {
    throw new TypeError("A system prompt is required.");
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new TypeError("At least one conversation message is required.");
  }
  return [{ role: "system", content: system }, ...messages];
}

export function normalizeWorkersAiStream(source) {
  if (!source || typeof source.getReader !== "function") {
    throw new TypeError("A readable Workers AI stream is required.");
  }
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = source.getReader();
  return new ReadableStream({
    async start(controller) {
      let buffer = "";
      let finished = false;
      const emit = (text) => {
        if (text) controller.enqueue(encoder.encode("data: " + JSON.stringify({
          choices: [{ delta: { content: text } }]
        }) + "\n\n"));
      };
      const processLine = (line) => {
        const trimmed = line.endsWith("\r") ? line.slice(0, -1) : line;
        if (!trimmed.startsWith("data:")) return;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") return;
        let packet;
        try { packet = JSON.parse(payload); } catch { return; }
        const openAiText = packet.choices?.[0]?.delta?.content;
        const nativeText = packet.response;
        if (typeof openAiText === "string") emit(openAiText);
        else if (typeof nativeText === "string") emit(nativeText);
        if (packet.error) throw new Error("Workers AI stream reported an error.");
      };
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          buffer += decoder.decode(part.value, { stream: true });
          let newline;
          while ((newline = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, newline);
            buffer = buffer.slice(newline + 1);
            processLine(line);
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) processLine(buffer);
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        finished = true;
        controller.close();
      } catch (error) {
        controller.error(error);
      } finally {
        try { reader.releaseLock(); } catch {}
      }
    },
    async cancel(reason) {
      try { await reader.cancel(reason); } catch {}
    }
  });
}

export async function runWorkersAi(env, { system, messages, stream = false, maxTokens = 420 } = {}) {
  if (!env?.AI || typeof env.AI.run !== "function") {
    throw new Error("Cloudflare Workers AI binding is unavailable.");
  }
  const model = typeof env.WORKERS_AI_MODEL === "string" && env.WORKERS_AI_MODEL.trim()
    ? env.WORKERS_AI_MODEL.trim()
    : DEFAULT_WORKERS_AI_MODEL;
  const result = await env.AI.run(model, {
    messages: buildWorkersAiMessages(system, messages),
    max_tokens: maxTokens,
    stream: stream === true
  });

  if (stream === true) {
    return new Response(normalizeWorkersAiStream(result), {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform"
      }
    });
  }

  if (!result || typeof result !== "object") {
    throw new Error("Cloudflare Workers AI returned an invalid response.");
  }
  return new Response(JSON.stringify(result), {
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}
