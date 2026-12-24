import Link from "next/link";

export default function HomePage() {
  return (
    <main className="arch-grid flex min-h-screen items-center justify-center px-5 py-12">
      <section className="arch-panel w-full max-w-2xl px-7 py-12 text-center sm:px-12">
        <p className="text-xs font-semibold tracking-[0.28em] text-slateMuted">RAMSEY AI</p>
        <h1 className="mt-4 text-3xl font-semibold tracking-[0.12em] text-crisp sm:text-5xl">
          BOTNEXA
        </h1>
        <div className="mx-auto mt-5 h-px w-24 bg-crimson" />
        <p className="mt-5 text-xs tracking-[0.2em] text-slateMuted">
          ENTERPRISE PLATFORM
        </p>
        <Link
          href="/workspace"
          className="mt-10 inline-flex min-h-11 items-center justify-center rounded-lg bg-crimson px-7 text-xs font-semibold tracking-[0.12em] text-crisp transition-opacity hover:opacity-90"
        >
          ENTER WORKSPACE
        </Link>
      </section>
    </main>
  );
}
