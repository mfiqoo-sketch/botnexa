import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { UserRole } from "@prisma/client";

export const SESSION_COOKIE = "botnexa_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8;

export type SessionClaims = {
  sub: string;
  tenantId: string;
  role: UserRole;
  iat: number;
  exp: number;
};

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("AUTH_SECRET must be configured with at least 32 bytes.");
  }
  return secret;
}

function sign(value: string): string {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

export function createSessionToken(input: {
  userId: string;
  tenantId: string;
  role: UserRole;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const claims: SessionClaims = {
    sub: input.userId,
    tenantId: input.tenantId,
    role: input.role,
    iat: now,
    exp: now + SESSION_TTL_SECONDS
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  try {
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra !== undefined) return null;

    const expected = Buffer.from(sign(payload), "base64url");
    const received = Buffer.from(signature, "base64url");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      return null;
    }

    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<SessionClaims>;
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof claims.sub !== "string" ||
      typeof claims.tenantId !== "string" ||
      !["OWNER", "ADMIN", "SUPPORT_AGENT", "VIEWER"].includes(String(claims.role)) ||
      typeof claims.exp !== "number" ||
      claims.exp <= now ||
      typeof claims.iat !== "number" ||
      claims.iat > now + 60
    ) return null;

    return claims as SessionClaims;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionClaims | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  return token ? verifySessionToken(token) : null;
}

export const SESSION_MAX_AGE = SESSION_TTL_SECONDS;
