import { createHmac, timingSafeEqual } from "node:crypto";

export type EmbedClaims = {
  tenantId: string;
  domain: string;
  iat: number;
  exp: number;
};

function secret(): string {
  const value = process.env.AUTH_SECRET;
  if (!value || Buffer.byteLength(value, "utf8") < 32) {
    throw new Error("AUTH_SECRET must be configured with at least 32 bytes.");
  }
  return value;
}

export function normalizeEmbedDomain(value: string): string | null {
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    const host = url.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".localhost")) return null;
    return host;
  } catch {
    return null;
  }
}

export function createEmbedToken(tenantId: string, domain: string): string {
  const now = Math.floor(Date.now() / 1000);
  const claims: EmbedClaims = { tenantId, domain, iat: now, exp: now + 600 };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", secret()).update(`ramsey-embed.${payload}`).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyEmbedToken(token: string): EmbedClaims | null {
  try {
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra !== undefined) return null;
    const expected = createHmac("sha256", secret()).update(`ramsey-embed.${payload}`).digest();
    const received = Buffer.from(signature, "base64url");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<EmbedClaims>;
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof claims.tenantId !== "string" || !claims.tenantId ||
      typeof claims.domain !== "string" || !claims.domain ||
      typeof claims.iat !== "number" || claims.iat > now + 60 ||
      typeof claims.exp !== "number" || claims.exp <= now || claims.exp - claims.iat > 600
    ) return null;
    return claims as EmbedClaims;
  } catch {
    return null;
  }
}
