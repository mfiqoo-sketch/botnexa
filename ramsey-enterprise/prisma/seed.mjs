import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

async function main() {
  const tenantSlug = required("SEED_TENANT_SLUG").toLowerCase();
  const tenantName = required("SEED_TENANT_NAME");
  const email = required("SEED_ADMIN_EMAIL").toLowerCase();
  const password = required("SEED_ADMIN_PASSWORD");

  if (!/^[a-z0-9-]{2,80}$/.test(tenantSlug)) {
    throw new Error("SEED_TENANT_SLUG must contain 2-80 lowercase letters, numbers, or hyphens.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("SEED_ADMIN_EMAIL must be a valid email address.");
  }
  if (password.length < 14 || password.length > 72) {
    throw new Error("SEED_ADMIN_PASSWORD must be 14-72 characters for bcrypt.");
  }

  const passwordHash = await hash(password, 12);
  await prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.upsert({
      where: { slug: tenantSlug },
      update: { name: tenantName },
      create: { slug: tenantSlug, name: tenantName }
    });

    await tx.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email } },
      update: { name: "Workspace Owner", passwordHash, role: "OWNER", isActive: true },
      create: {
        tenantId: tenant.id,
        email,
        name: "Workspace Owner",
        passwordHash,
        role: "OWNER",
        isActive: true
      }
    });

    await tx.assistantConfig.upsert({
      where: { tenantId: tenant.id },
      update: {},
      create: { tenantId: tenant.id }
    });
  });

  process.stdout.write("Workspace owner and RAMSEY configuration seeded successfully.\n");
}

main()
  .catch((error) => {
    process.stderr.write(`Seed failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
