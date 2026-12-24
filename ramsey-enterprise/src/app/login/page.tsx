"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

export default function LoginPage() {
  const [tenantSlug, setTenantSlug] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantSlug, email, password })
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Unable to sign in.");
        return;
      }
      window.location.assign("/workspace");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="arch-grid flex min-h-screen items-center justify-center px-5 py-10">
      <section className="arch-panel w-full max-w-md p-7 sm:p-9">
        <Link href="/" className="text-xs tracking-[0.2em] text-slateMuted">RAMSEY AI · BOTNEXA</Link>
        <h1 className="mt-5 text-2xl font-semibold text-crisp">Workspace sign in</h1>
        <p className="mt-2 text-sm text-slateMuted">Sign in with your organization workspace credentials.</p>
        <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
          <label className="block text-xs text-slateMuted">
            Workspace ID
            <input required autoComplete="organization" value={tenantSlug} onChange={(event) => setTenantSlug(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-crisp outline-none focus:border-crimson" />
          </label>
          <label className="block text-xs text-slateMuted">
            Email
            <input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-crisp outline-none focus:border-crimson" />
          </label>
          <label className="block text-xs text-slateMuted">
            Password
            <input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-crisp outline-none focus:border-crimson" />
          </label>
          {error ? <p role="alert" className="text-sm text-crimson">{error}</p> : null}
          <button disabled={busy} type="submit" className="min-h-11 w-full rounded-lg bg-crimson px-5 text-xs font-semibold tracking-widest text-crisp disabled:opacity-60">
            {busy ? "SIGNING IN…" : "SIGN IN"}
          </button>
        </form>
      </section>
    </main>
  );
}
