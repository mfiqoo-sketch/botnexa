import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

const idSchema = z.string().cuid();

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid conversation ID." }, { status: 400 });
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

    const session = await prisma.chatSession.findFirst({
      where: { id, tenantId: user.tenantId },
      select: {
        id: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        messages: {
          orderBy: { createdAt: "asc" },
          take: 200,
          select: {
            id: true,
            role: true,
            content: true,
            citations: true,
            createdAt: true
          }
        }
      }
    });
    if (!session) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });

    return NextResponse.json({ item: session });
  } catch (error) {
    console.error("Remsy conversation fetch failed:", error);
    return NextResponse.json({ error: "Conversation could not be loaded." }, { status: 503 });
  }
}
