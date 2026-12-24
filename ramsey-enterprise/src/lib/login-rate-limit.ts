import { createHash } from "node:crypto";

type LimitResult = { allowed: boolean; retryAfterSeconds: number };

const WINDOW_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 8;
const localBuckets = new Map<string, { count: number; resetAt: number }>();

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function checkLoginRateLimit(keys: string[]): Promise<LimitResult> {
  const now = Math.floor(Date.now() / 1000);
  const uniqueKeys = [...new Set(keys.map((key) => digest(key)))];

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (url && token) {
    const script = [
      "local max = tonumber(ARGV[1])",
      "local window = tonumber(ARGV[2])",
      "local results = {}",
      "for i, key in ipairs(KEYS) do",
      "  local count = redis.call('INCR', key)",
      "  if count == 1 then redis.call('EXPIRE', key, window) end",
      "  local ttl = redis.call('TTL', key)",
      "  table.insert(results, count)",
      "  table.insert(results, ttl)",
      "end",
      "return results"
    ].join("\n");

    const response = await fetch(url.replace(/\/$/, ""), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([
        "EVAL",
        script,
        String(uniqueKeys.length),
        ...uniqueKeys.map((key) => `ramsey:login:${key}`),
        String(MAX_ATTEMPTS),
        String(WINDOW_SECONDS)
      ]),
      cache: "no-store"
    });

    if (!response.ok) throw new Error("Shared login rate limiter unavailable.");
    const result = await response.json() as { result?: number[]; error?: string };
    if (result.error || !Array.isArray(result.result)) {
      throw new Error("Shared login rate limiter returned an invalid response.");
    }

    let retryAfterSeconds = 0;
    for (let index = 0; index < result.result.length; index += 2) {
      const count = result.result[index];
      const ttl = result.result[index + 1] ?? WINDOW_SECONDS;
      if (count > MAX_ATTEMPTS) retryAfterSeconds = Math.max(retryAfterSeconds, ttl);
    }
    return { allowed: retryAfterSeconds === 0, retryAfterSeconds };
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Shared login rate limiting must be configured in production.");
  }

  for (const [key, bucket] of localBuckets) {
    if (bucket.resetAt <= now) localBuckets.delete(key);
  }

  let retryAfterSeconds = 0;
  for (const key of uniqueKeys) {
    const bucket = localBuckets.get(key);
    if (bucket && bucket.count >= MAX_ATTEMPTS && bucket.resetAt > now) {
      retryAfterSeconds = Math.max(retryAfterSeconds, bucket.resetAt - now);
    }
  }
  if (retryAfterSeconds > 0) return { allowed: false, retryAfterSeconds };

  for (const key of uniqueKeys) {
    const bucket = localBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      localBuckets.set(key, { count: 1, resetAt: now + WINDOW_SECONDS });
    } else {
      bucket.count += 1;
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}
