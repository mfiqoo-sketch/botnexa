import { createHash } from "node:crypto";

type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

const WINDOW_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 8;
const localAttempts = new Map<string, { count: number; resetAt: number }>();

const incrementScript = [
  "local count = redis.call('INCR', KEYS[1])",
  "if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end",
  "local ttl = redis.call('TTL', KEYS[1])",
  "return {count, ttl}"
].join("\n");

function hashedKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function incrementRemote(key: string): Promise<{ count: number; ttl: number }> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Shared login rate limiting is not configured.");

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(["EVAL", incrementScript, "1", key, String(WINDOW_SECONDS)]),
    cache: "no-store"
  });

  if (!response.ok) throw new Error("Shared login rate limiter request failed.");
  const payload = await response.json() as { result?: [number, number]; error?: string };
  if (payload.error || !Array.isArray(payload.result)) {
    throw new Error("Shared login rate limiter returned an invalid response.");
  }

  return {
    count: Number(payload.result[0]),
    ttl: Math.max(1, Number(payload.result[1]))
  };
}

function incrementLocal(key: string, now: number): { count: number; ttl: number } {
  const current = localAttempts.get(key);
  if (!current || current.resetAt <= now) {
    const resetAt = now + WINDOW_SECONDS * 1000;
    localAttempts.set(key, { count: 1, resetAt });
    return { count: 1, ttl: WINDOW_SECONDS };
  }

  current.count += 1;
  return {
    count: current.count,
    ttl: Math.max(1, Math.ceil((current.resetAt - now) / 1000))
  };
}

export async function checkLoginRateLimit(subjects: string[]): Promise<RateLimitResult> {
  if (subjects.length === 0 || subjects.some((subject) => !subject)) {
    throw new Error("At least one login rate-limit subject is required.");
  }

  const isProduction = process.env.NODE_ENV === "production";
  const hasRedis = Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );

  if (isProduction && !hasRedis && process.env.CI !== "true") {
    throw new Error("Shared login rate limiting is required in production.");
  }

  let allowed = true;
  let retryAfterSeconds = 0;

  for (const subject of subjects) {
    const key = `ramsey:login:${hashedKey(subject)}`;
    const result = hasRedis
      ? await incrementRemote(key)
      : incrementLocal(key, Date.now());

    if (result.count > MAX_ATTEMPTS) {
      allowed = false;
      retryAfterSeconds = Math.max(retryAfterSeconds, result.ttl);
    }
  }

  return { allowed, retryAfterSeconds };
}
