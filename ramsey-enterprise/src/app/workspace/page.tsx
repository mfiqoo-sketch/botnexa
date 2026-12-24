import Link from "next/link";
import { RAMSEY_MODULES } from "@/config/modules";

export default function WorkspacePage() {
  const liveModules = RAMSEY_MODULES.filter((module) => module.status === "LIVE");

  return (
    <main className="min-h-screen bg-obsidian px-4 py-8 text-crisp sm:px-8">
      <header className="mx-auto flex max-w-7xl items-end justify-between border-b border-white/10 pb-5">
        <div>
          <p className="text-xs tracking-[0.2em] text-slateMuted">BOTNEXA ENTERPRISE PLATFORM</p>
          <h1 className="mt-2 text-2xl font-semibold">RAMSEY AI Workspace</h1>
        </div>
        <span className="rounded-full border border-white/10 px-3 py-1 text-[10px] tracking-wider text-slateMuted">FOUNDATION</span>
      </header>
      <section className="mx-auto mt-8 grid max-w-7xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {liveModules.map((module) => (
          <Link
            key={module.slug}
            href={`/workspace/${module.slug}`}
            className="arch-panel min-h-28 p-4 transition-colors hover:border-crimson/60"
          >
            <p className="text-[10px] tracking-widest text-slateMuted">{String(module.id).padStart(2, "0")}</p>
            <h2 className="mt-3 text-sm font-semibold">{module.name}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slateMuted">{module.shortDesc}</p>
          </Link>
        ))}
      </section>
      <section className="arch-dashed mx-auto mt-5 max-w-7xl p-4">
        <p className="text-[10px] font-semibold tracking-[0.16em] text-crimson">SCHEDULED — NOT LIVE</p>
        <h2 className="mt-2 text-sm font-semibold">Future Roadmap</h2>
        <p className="mt-1 text-xs text-slateMuted">Future capabilities remain disabled and are not available to chat or website embeds.</p>
      </section>
    </main>
  );
}
