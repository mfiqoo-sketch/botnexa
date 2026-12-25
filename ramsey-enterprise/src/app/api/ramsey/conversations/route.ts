import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

const cursorSchema = z.string().cuid().optional();

export async function GET(request: NextRequest) {
  const parsedCursor = cursorSchema.safeParse(request.nextUrl.searchParams.get("cursor") || undefined);
  if (!parsedCursor.success) {
    return NextResponse.json({ error: "Invalid conversation cursor." }, { status: 400 });
  }

  const claims = await getSession();
  if (!claims) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const user = await prisma.user.findFirst({
      where: {
        id: claims.sub,
        tenantId: claims.tenantId,
        isActive: true,
        tenant: { status: "ACTIVE" }
      },
      select: { tenantId: true }
    });
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

    const sessions = await prisma.chatSession.findMany({
      where: { tenantId: user.tenantId },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      ...(parsedCursor.data ? { cursor: { id: parsedCursor.data }, skip: 1 } : {}),
      take: 26,
      select: {
        id: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { content: true, role: true, createdAt: true }
        }
      }
    });

    const hasMore = sessions.length > 25;
    const page = sessions.slice(0, 25);
    return NextResponse.json({
      items: page.map((session) => ({
        id: session.id,
        status: session.status,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messageCount: session._count.messages,
        lastMessage: session.messages[0] ?? null
      })),
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null
    });
  } catch (error) {
    console.error("Remsy conversation list failed:", error);
    return NextResponse.json({ error: "Conversation history is temporarily unavailable." }, { status: 503 });
  }
}
