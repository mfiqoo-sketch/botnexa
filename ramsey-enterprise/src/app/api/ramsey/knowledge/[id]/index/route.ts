import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

function originAllowed(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (!configured) return process.env.NODE_ENV !== "production";
  try {
    return new URL(origin).origin === new URL(configured).origin;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  const claims = await getSession();
  if (!claims) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const user = await prisma.user.findFirst({
      where: {
        id: claims.sub,
        tenantId: claims.tenantId,
        isActive: true,
        role: { in: ["OWNER", "ADMIN"] },
        tenant: { status: "ACTIVE" }
      },
      select: { id: true, tenantId: true }
    });
    if (!user) {
      return NextResponse.json({ error: "You do not have permission to index knowledge." }, { status: 403 });
    }

    const { id } = await context.params;
    const item = await prisma.knowledgeItem.findFirst({
      where: { id, tenantId: user.tenantId },
      select: { id: true, title: true, content: true }
    });
    if (!item) return NextResponse.json({ error: "Knowledge item not found." }, { status: 404 });

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Embedding service is not configured." }, { status: 503 });

    const client = new OpenAI({ apiKey });
    const result = await client.embeddings.create({
      model: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
      input: `${item.title}\n\n${item.content.slice(0, 24000)}`,
      encoding_format: "float"
    });
    const embedding = result.data[0]?.embedding;
    if (!embedding || embedding.length === 0 || embedding.some((value) => !Number.isFinite(value))) {
      throw new Error("Embedding provider returned an invalid vector.");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.knowledgeItem.updateMany({
        where: { id: item.id, tenantId: user.tenantId },
        data: { embedding, status: "INDEXED" }
      });
      if (result.count !== 1) return false;
      await tx.auditLog.create({
        data: {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "KNOWLEDGE_INDEX",
          target: item.id,
          metadata: { model: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small", dimensions: embedding.length }
        }
      });
      return true;
    });
    if (!updated) {
      return NextResponse.json({ error: "Knowledge item changed during indexing." }, { status: 409 });
    }

    return NextResponse.json({
      success: true,
      item: { id: item.id, status: "INDEXED", dimensions: embedding.length }
    });
  } catch (error) {
    console.error("Knowledge indexing failed:", error);
    return NextResponse.json({ error: "Knowledge indexing failed. The item remains unavailable to RAMSEY until indexing succeeds." }, { status: 503 });
  }
}
