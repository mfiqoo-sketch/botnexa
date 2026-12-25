import Link from "next/link";

export default function HomePage() {
  return (
    <main className="relative flex min-h-[100svh] items-center justify-center overflow-hidden bg-[#0F1216] px-5 text-[#F5F7FA]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden opacity-60 md:block"
        style={{ backgroundImage: "linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)", backgroundSize: "48px 48px" }} />
      <section className="relative hidden w-full max-w-3xl flex-col items-center rounded-xl border border-white/[0.09] bg-[#171B21] px-12 py-16 text-center md:flex">
        <p className="text-xs font-semibold tracking-[0.32em] text-[#9AA5B4]">RAMSEY AI</p>
        <h1 className="mt-5 text-4xl font-semibold tracking-[0.18em] sm:text-6xl">BOTNEXA</h1>
        <div className="mt-6 h-px w-28 bg-[#D91E46]" />
        <p className="mt-6 text-[10px] tracking-[0.28em] text-[#9AA5B4]">ENTERPRISE PLATFORM</p>
        <Link href="/workspace" className="mt-12 inline-flex min-h-11 items-center justify-center rounded-md bg-[#D91E46] px-8 text-[10px] font-semibold tracking-[0.16em] text-white transition-opacity hover:opacity-90">ENTER WORKSPACE</Link>
      </section>
      <section className="relative flex min-h-[78svh] w-full max-w-sm flex-col justify-between py-8 md:hidden">
        <div className="flex items-center justify-between text-[9px] tracking-[0.2em] text-[#9AA5B4]"><span>RAMSEY AI</span><span>BOTNEXA</span></div>
        <div className="flex items-stretch gap-5">
          <div className="w-px shrink-0 bg-[#D91E46]" />
          <div className="py-3">
            <p className="text-[10px] tracking-[0.2em] text-[#9AA5B4]">ENTERPRISE PLATFORM</p>
            <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-[0.08em]">RAMSEY<br />AI</h1>
            <p className="mt-3 text-sm font-medium tracking-[0.24em] text-white">BOTNEXA</p>
          </div>
        </div>
        <Link href="/workspace" className="flex min-h-14 items-center justify-center border border-[#D91E46] text-xs font-semibold tracking-[0.3em] text-white transition-colors hover:bg-[#D91E46]">LAUNCH</Link>
      </section>
    </main>
  );
}
