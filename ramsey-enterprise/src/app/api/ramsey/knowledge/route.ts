import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

const createSchema = z.object({
  title: z.string().trim().min(2).max(160),
  sourceType: z.enum(["TEXT", "URL", "FILE"]),
  content: z.string().trim().min(1).max(100000),
  sourceUrl: z.string().url().max(2048).optional()
}).superRefine((value, context) => {
  if (value.sourceType === "URL" && !value.sourceUrl) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["sourceUrl"],
      message: "A source URL is required for URL knowledge."
    });
  }
});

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

async function getActiveUser() {
  const claims = await getSession();
  if (!claims) return null;
  return prisma.user.findFirst({
    where: {
      id: claims.sub,
      tenantId: claims.tenantId,
      isActive: true,
      tenant: { status: "ACTIVE" }
    },
    select: { id: true, tenantId: true, role: true }
  });
}

export async function GET(request: NextRequest) {
  const user = await getActiveUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const cursor = request.nextUrl.searchParams.get("cursor");
  const items = await prisma.knowledgeItem.findMany({
    where: { tenantId: user.tenantId },
    orderBy: { createdAt: "desc" },
    take: 51,
    ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    select: {
      id: true,
      title: true,
      sourceType: true,
      sourceUrl: true,
      status: true,
      createdAt: true,
      updatedAt: true
    }
  });

  const hasMore = items.length > 50;
  const page = hasMore ? items.slice(0, 50) : items;
  return NextResponse.json({
    items: page,
    nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null
  });
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  const user = await getActiveUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (user.role !== "OWNER" && user.role !== "ADMIN") {
    return NextResponse.json({ error: "You do not have permission to add knowledge." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter valid knowledge details." }, { status: 400 });
  }

  const item = await prisma.knowledgeItem.create({
    data: {
      tenantId: user.tenantId,
      title: parsed.data.title,
      sourceType: parsed.data.sourceType,
      content: parsed.data.content,
      sourceUrl: parsed.data.sourceUrl,
      status: "PENDING"
    },
    select: {
      id: true,
      title: true,
      sourceType: true,
      sourceUrl: true,
      status: true,
      createdAt: true
    }
  });

  return NextResponse.json({ item }, { status: 201 });
}
