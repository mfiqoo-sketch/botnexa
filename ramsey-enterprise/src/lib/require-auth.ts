import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");

  const user = await prisma.user.findFirst({
    where: {
      id: session.sub,
      tenantId: session.tenantId,
      isActive: true,
      tenant: { status: "ACTIVE" }
    },
    select: {
      id: true,
      tenantId: true,
      name: true,
      email: true,
      role: true,
      tenant: { select: { name: true, slug: true } }
    }
  });

  if (!user) redirect("/login");
  return user;
}
