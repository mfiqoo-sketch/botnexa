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
  let downstreamCancelled = false;

  const cancelUpstream = (reason) => {
    try {
      return reader.cancel(reason).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  };

  const pump = async (controller) => {
    let buffer = "";
    let providerStreamComplete = false;
    const emit = (text) => {
      if (text) controller.enqueue(encoder.encode("data: " + JSON.stringify({
        choices: [{ delta: { content: text } }]
      }) + "\n\n"));
    };
    const processLine = (line) => {
      const trimmed = line.endsWith("\r") ? line.slice(0, -1) : line;
      if (!trimmed.startsWith("data:")) return;
      const payload = trimmed.slice(5).trim();
      if (!payload) return;
      if (payload === "[DONE]") {
        providerStreamComplete = true;
        return;
      }
      let packet;
      try { packet = JSON.parse(payload); }
      catch { throw new Error("Workers AI stream returned malformed event data."); }
      if (!packet || typeof packet !== "object" || Array.isArray(packet)) {
        throw new Error("Workers AI stream returned an unsupported event shape.");
      }
      if (packet.error) throw new Error("Workers AI stream reported an error.");
      if (Object.prototype.hasOwnProperty.call(packet, "response")) {
        if (typeof packet.response !== "string") {
          throw new Error("Workers AI stream returned an invalid native response field.");
        }
        emit(packet.response);
        return;
      }
      if (Array.isArray(packet.choices)) {
        for (const choice of packet.choices) {
          if (!choice || typeof choice !== "object" || Array.isArray(choice)) {
            throw new Error("Workers AI stream returned an invalid choice.");
          }
          if (choice.delta === undefined) continue;
          if (!choice.delta || typeof choice.delta !== "object" || Array.isArray(choice.delta)) {
            throw new Error("Workers AI stream returned an invalid delta.");
          }
          if (choice.delta.content !== undefined) {
            if (typeof choice.delta.content !== "string") {
              throw new Error("Workers AI stream returned invalid delta content.");
            }
            emit(choice.delta.content);
          }
        }
        return;
      }
      if (packet.usage && typeof packet.usage === "object" && !Array.isArray(packet.usage)) return;
      throw new Error("Workers AI stream returned an unsupported event shape.");
    };

    try {
      while (!downstreamCancelled) {
        const part = await reader.read();
        if (downstreamCancelled || part.done) break;
        buffer += decoder.decode(part.value, { stream: true });
        let newline;
        while ((newline = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          processLine(line);
        }
      }
      if (downstreamCancelled) return;
      buffer += decoder.decode();
      if (buffer.trim()) processLine(buffer);
      if (!providerStreamComplete) {
        throw new Error("Workers AI stream ended before its completion marker.");
      }
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    } catch (error) {
      // Fail the client stream immediately, but signal upstream cancellation
      // without waiting for a provider pull that may never settle.
      void cancelUpstream(error);
      if (!downstreamCancelled) {
        try { controller.error(error); } catch {}
      }
    } finally {
      try { reader.releaseLock(); } catch {}
    }
  };

  return new ReadableStream({
    // Do not return the pump promise from start(). Keeping it detached allows
    // downstream cancel() to run while the pump is waiting on upstream read().
    start(controller) {
      void pump(controller);
    },
    async cancel(reason) {
      downstreamCancelled = true;
      await cancelUpstream(reason);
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

  if (!result || typeof result !== "object" || result.error) {
    throw new Error("Cloudflare Workers AI returned an invalid response.");
  }
  // Workers AI text-generation models commonly return { response: "..." },
  // while OpenAI-compatible models may already return choices[]. Normalize
  // both shapes because the existing Worker chat contract reads choices[0].
  const normalized = result.choices?.[0]?.message?.content
    ? result
    : typeof result.response === "string"
      ? { choices: [{ message: { role: "assistant", content: result.response } }] }
      : null;
  if (!normalized) {
    throw new Error("Cloudflare Workers AI returned an unsupported response shape.");
  }
  return new Response(JSON.stringify(normalized), {
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}
