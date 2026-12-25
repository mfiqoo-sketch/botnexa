"use client";

import Link from "next/link";
import { useState } from "react";
import { REMSY_MODULES } from "@/config/modules";

const icons: Record<string, string> = {
  identity: "ID", chat: "CH", multimodal: "MM", knowledge: "KN",
  support: "SI", language: "LA", personality: "PE", studio: "RS",
  security: "SE", analytics: "AN", embed: "WI", admin: "AD", rules: "BR"
};

const futureItems = [
  "Multi-Agent", "Advanced Voice", "CRM / E-commerce Sync",
  "Appointments", "API Builder", "Multi-Channel"
];

export default function WorkspaceDashboard() {
  const [collapsed, setCollapsed] = useState(false);
  const liveModules = REMSY_MODULES.filter((module) => module.status === "LIVE");

  return (
    <main className="h-dvh overflow-hidden bg-[#0F1216] text-[#F5F7FA] lg:flex lg:h-auto lg:min-h-screen lg:overflow-visible">
      <aside className={`hidden shrink-0 border-r border-white/[0.09] bg-[#12161B] transition-[width] duration-200 lg:flex lg:flex-col ${collapsed ? "w-[76px]" : "w-[240px]"}`}>
        <div className="flex h-[76px] items-center gap-3 border-b border-white/[0.09] px-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-white/20 text-xs font-semibold tracking-wider text-white">RA</div>
          {!collapsed && <div><p className="text-xs font-semibold tracking-[0.16em]">Remsy AI</p><p className="mt-1 text-[9px] tracking-[0.15em] text-[#9AA5B4]">BOTNEXA</p></div>}
        </div>
        <nav className="flex-1 space-y-1 px-3 py-5">
          <p className={`mb-3 px-3 text-[9px] tracking-[0.18em] text-[#9AA5B4] ${collapsed ? "sr-only" : ""}`}>WORKSPACE</p>
          {liveModules.map((module) => (
            <Link key={module.slug} href={`/workspace/${module.slug}`} title={collapsed ? module.name : undefined}
              className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-xs text-[#9AA5B4] transition-colors hover:bg-white/[0.05] hover:text-white">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center border border-white/[0.12] text-[9px]">{icons[module.slug]}</span>
              {!collapsed && <span>{module.name}</span>}
            </Link>
          ))}
        </nav>
        <div className="border-t border-white/[0.09] p-3">
          <button onClick={() => setCollapsed(!collapsed)} className="w-full rounded-lg px-3 py-2 text-left text-xs text-[#9AA5B4] hover:bg-white/[0.05]">
            {collapsed ? "»" : "Collapse sidebar  «"}
          </button>
        </div>
      </aside>

      <div className="h-[calc(100dvh-62px)] min-w-0 flex-1 overflow-y-auto pb-24 lg:h-auto lg:overflow-visible lg:pb-8">
        <header className="flex min-h-[76px] items-center justify-between border-b border-white/[0.09] px-5 sm:px-8">
          <div>
            <p className="text-[10px] tracking-[0.16em] text-[#9AA5B4]">BOTNEXA / WORKSPACE</p>
            <h1 className="mt-1 text-lg font-semibold tracking-wide sm:text-xl">Remsy AI Dashboard</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 sm:flex"><span className="h-2 w-2 rounded-full bg-[#D91E46]" /><span className="text-[10px] tracking-wider text-[#9AA5B4]">WORKSPACE</span></span>
            <Link href="/workspace/chat" className="rounded-lg bg-[#D91E46] px-4 py-2.5 text-[10px] font-semibold tracking-[0.12em] text-white transition-opacity hover:opacity-90">OPEN Remsy AI</Link>
          </div>
        </header>

        <div className="mx-auto max-w-[1600px] px-4 py-5 sm:px-8 sm:py-7">
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            {[
              ["KPI", "—", "Live workspace metrics"],
              ["Total costs", "—", "Usage data unavailable"],
              ["Customers", "—", "Tenant customer records"],
              ["Average", "—", "Response time"],
              ["Performance rate", "—", "Measured performance"]
            ].map(([label, value, detail], index) => (
              <article key={label} className={`rounded-xl border border-white/[0.09] bg-[#171B21] p-4 ${index > 1 ? "hidden xl:block" : ""}`}>
                <p className="text-[9px] tracking-[0.15em] text-[#9AA5B4]"><span className="xl:hidden">{index === 0 ? "ACTIVE USER CONVERSATIONS" : index === 1 ? "AVERAGE RESPONSE TIME" : label.toUpperCase()}</span><span className="hidden xl:inline">{label.toUpperCase()}</span></p>
                <p className="mt-3 text-2xl font-semibold tabular-nums">{value}</p>
                <p className="mt-1 text-[10px] text-[#9AA5B4]"><span className="xl:hidden">{index === 0 ? "Current active conversations" : index === 1 ? "Measured response time" : detail}</span><span className="hidden xl:inline">{detail}</span></p>
              </article>
            ))}
          </section>

          <section className="mt-7 flex items-center justify-between">
            <div><p className="text-[10px] tracking-[0.16em] text-[#9AA5B4]">CONTROL CENTRE</p><h2 className="mt-1 text-base font-semibold">Core Modules</h2></div>
            <span className="text-[10px] text-[#9AA5B4]">01 — 13</span>
          </section>
          <section className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-5">
            {liveModules.map((module) => (
              <Link key={module.slug} href={`/workspace/${module.slug}`}
                className="group min-h-[126px] rounded-xl border border-white/[0.09] bg-[#171B21] p-4 transition-colors hover:border-[#D91E46]/70">
                <div className="flex items-center justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.12] text-[9px] text-[#9AA5B4]">{icons[module.slug]}</span>
                  <span className="text-[10px] tabular-nums text-[#9AA5B4]">{String(module.id).padStart(2, "0")}</span>
                </div>
                <h3 className="mt-4 text-xs font-semibold group-hover:text-white">{module.name}</h3>
                <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-[#9AA5B4]">{module.shortDesc}</p>
              </Link>
            ))}
          </section>

          <section className="mt-5 rounded-xl border border-dashed border-white/20 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="text-[9px] font-semibold tracking-[0.17em] text-[#D91E46]">SCHEDULED — NOT LIVE</p><h2 className="mt-1 text-sm font-semibold">Future Roadmap</h2></div>
              <span className="text-[9px] tracking-wider text-[#9AA5B4]">LOCKED</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
              {futureItems.map((item) => <div key={item} className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-3 text-[10px] text-[#9AA5B4]">{item}</div>)}
            </div>
          </section>
        </div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-white/[0.1] bg-[#12161B]/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {["Dashboard", "Chat", "Schedule", "Settings"].map((tab, index) => (
          <Link key={tab} href={index === 0 ? "/workspace" : index === 1 ? "/workspace/chat" : index === 2 ? "/workspace/support" : "/workspace/admin"}
            className={`flex min-h-[62px] flex-col items-center justify-center gap-1 text-[9px] ${index === 0 ? "text-[#D91E46]" : "text-[#9AA5B4]"}`}>
            <span className="text-sm">{["⌂", "▤", "▦", "⚙"][index]}</span>{tab}
          </Link>
        ))}
      </nav>
    </main>
  );
}
