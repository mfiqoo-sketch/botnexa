import { NextRequest, NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/session";

export const runtime = "nodejs";

const loginSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(80).regex(/^[a-z0-9-]+$/),
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200)
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid workspace, email, and password." }, { status: 400 });
  }

  try {
    const tenant = await prisma.tenant.findUnique({
      where: { slug: parsed.data.tenantSlug },
      select: { id: true, status: true }
    });

    if (!tenant || tenant.status !== "ACTIVE") {
      return NextResponse.json({ error: "Invalid sign-in details." }, { status: 401 });
    }

    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findUnique({
      where: { tenantId_email: { tenantId: tenant.id, email } },
      select: { id: true, tenantId: true, passwordHash: true, role: true, isActive: true }
    });

    const validPassword = user
      ? await compare(parsed.data.password, user.passwordHash).catch(() => false)
      : false;

    if (!user || !user.isActive || !validPassword) {
      return NextResponse.json({ error: "Invalid sign-in details." }, { status: 401 });
    }

    const token = createSessionToken({
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role
    });

    const response = NextResponse.json({ success: true });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE
    });
    return response;
  } catch (error) {
    console.error("Authentication request failed:", error);
    return NextResponse.json({ error: "Sign-in is temporarily unavailable." }, { status: 503 });
  }
}
