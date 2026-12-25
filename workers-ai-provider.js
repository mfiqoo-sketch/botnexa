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
    if (!result || typeof result.getReader !== "function") {
      throw new Error("Cloudflare Workers AI did not return a readable stream.");
    }
    return new Response(result, {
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
