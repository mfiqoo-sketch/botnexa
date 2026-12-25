import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { createEmbedToken, normalizeEmbedDomain } from "@/lib/embed-token";

export const runtime = "nodejs";

const schema = z.object({ domain: z.string().trim().min(1).max(253) });

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (origin && appUrl) {
    try {
      if (new URL(origin).origin !== new URL(appUrl).origin) {
        return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
    }
  }

  const claims = await getSession();
  if (!claims) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  const domain = parsed.success ? normalizeEmbedDomain(parsed.data.domain) : null;
  if (!domain) return NextResponse.json({ error: "Enter a valid website domain." }, { status: 400 });

  try {
    const user = await prisma.user.findFirst({
      where: {
        id: claims.sub,
        tenantId: claims.tenantId,
        isActive: true,
        role: { in: ["OWNER", "ADMIN"] },
        tenant: { status: "ACTIVE" }
      },
      select: { id: true, tenantId: true, tenant: { select: { allowedDomains: true } } }
    });
    if (!user) return NextResponse.json({ error: "You do not have permission to manage website embeds." }, { status: 403 });

    const allowed = user.tenant.allowedDomains
      .map(normalizeEmbedDomain)
      .filter((value): value is string => Boolean(value));
    if (!allowed.includes(domain)) {
      return NextResponse.json({ error: "This domain is not in the tenant allowlist. Add it to allowedDomains first." }, { status: 403 });
    }

    const token = createEmbedToken(user.tenantId, domain);
    await prisma.auditLog.create({
      data: {
        tenantId: user.tenantId,
        actorId: user.id,
        action: "EMBED_TOKEN_ISSUED",
        target: domain,
        metadata: { expiresInSeconds: 600 }
      }
    });
    return NextResponse.json({ token, expiresInSeconds: 600, domain });
  } catch (error) {
    console.error("Embed token issuance failed:", error);
    return NextResponse.json({ error: "Embed token service is temporarily unavailable." }, { status: 503 });
  }
}
