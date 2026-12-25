import { notFound } from "next/navigation";
import { FEATURE_FLAGS } from "@/config/featureFlags";
import { RAMSEY_MODULES } from "@/config/modules";
import KnowledgeManager from "../knowledge-manager";
import RamseyChat from "../chat-interface";

export default async function ModulePage({
  params
}: {
  params: Promise<{ module: string }>;
}) {
  const { module: slug } = await params;
  const moduleConfig = RAMSEY_MODULES.find((item) => item.slug === slug);

  if (!moduleConfig) notFound();

  if (slug === "knowledge") return <KnowledgeManager />;
  if (slug === "chat") return <RamseyChat />;

  if (moduleConfig.status === "SCHEDULED" && !FEATURE_FLAGS.FUTURE_ROADMAP_ENABLED) {
    return (
      <main className="min-h-screen bg-obsidian px-4 py-10 text-crisp sm:px-8">
        <section className="arch-dashed mx-auto max-w-2xl p-6">
          <p className="text-xs font-semibold tracking-[0.16em] text-crimson">SCHEDULED — NOT LIVE</p>
          <h1 className="mt-3 text-xl font-semibold">{moduleConfig.name}</h1>
          <p className="mt-2 text-sm leading-relaxed text-slateMuted">
            This capability is intentionally disabled. It is not available to tenant chat or website embeds.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-obsidian px-4 py-8 text-crisp sm:px-8">
      <section className="arch-panel mx-auto max-w-4xl p-6">
        <p className="text-xs tracking-[0.16em] text-slateMuted">
          MODULE {String(moduleConfig.id).padStart(2, "0")} · {moduleConfig.status}
        </p>
        <h1 className="mt-3 text-2xl font-semibold">{moduleConfig.name}</h1>
        <p className="mt-2 text-sm text-slateMuted">{moduleConfig.shortDesc}</p>
        <div className="mt-6 border-t border-white/10 pt-5">
          <p className="text-xs leading-relaxed text-slateMuted">
            Foundation route established. Module functionality will be implemented only after its
            tenant-scoped API, permissions, validation, and audit behavior are defined.
          </p>
        </div>
      </section>
    </main>
  );
}
