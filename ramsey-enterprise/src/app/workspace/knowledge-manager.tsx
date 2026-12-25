"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

type KnowledgeItem = {
  id: string;
  title: string;
  sourceType: string;
  status: string;
  createdAt: string;
};

export default function KnowledgeManager() {
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [indexing, setIndexing] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  async function loadItems() {
    setLoading(true);
    try {
      const response = await fetch("/api/ramsey/knowledge", { cache: "no-store" });
      const data = await response.json() as { items?: KnowledgeItem[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Knowledge could not be loaded.");
      setItems(data.items ?? []);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Knowledge could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadItems(); }, []);

  async function addKnowledge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch("/api/ramsey/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, sourceType: "TEXT", content })
      });
      const data = await response.json() as { item?: KnowledgeItem; error?: string };
      if (!response.ok || !data.item) throw new Error(data.error || "Knowledge could not be saved.");
      setItems((current) => [data.item!, ...current]);
      setTitle("");
      setContent("");
      setNotice("Knowledge saved. Index it before RAMSEY can use it.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Knowledge could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function indexItem(id: string) {
    setIndexing(id);
    setNotice("");
    try {
      const response = await fetch(`/api/ramsey/knowledge/${encodeURIComponent(id)}/index`, { method: "POST" });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Indexing failed.");
      setItems((current) => current.map((item) => item.id === id ? { ...item, status: "INDEXED" } : item));
      setNotice("Knowledge indexed successfully.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Indexing failed.");
    } finally {
      setIndexing(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#0F1216] px-4 py-6 text-[#F5F7FA] sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/workspace" className="text-[10px] tracking-[0.16em] text-[#9AA5B4] hover:text-white">← DASHBOARD</Link>
        <header className="mt-5 border-b border-white/[0.09] pb-5">
          <p className="text-[10px] tracking-[0.18em] text-[#9AA5B4]">MODULE 04 / VERIFIED SOURCES</p>
          <h1 className="mt-2 text-2xl font-semibold">Business Knowledge</h1>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-[#9AA5B4]">Add trusted business information for RAMSEY. New records remain pending until embedding indexing succeeds.</p>
        </header>

        <section className="mt-6 rounded-xl border border-white/[0.09] bg-[#171B21] p-4 sm:p-6">
          <h2 className="text-sm font-semibold">Add knowledge</h2>
          <form onSubmit={addKnowledge} className="mt-4 space-y-4">
            <label className="block text-xs text-[#9AA5B4]">Title
              <input required minLength={2} maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-white/10 bg-[#0F1216] px-3 text-sm text-white outline-none focus:border-[#D91E46]" placeholder="e.g. Business opening hours" />
            </label>
            <label className="block text-xs text-[#9AA5B4]">Information
              <textarea required maxLength={100000} rows={6} value={content} onChange={(event) => setContent(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-[#0F1216] p-3 text-sm leading-relaxed text-white outline-none focus:border-[#D91E46]" placeholder="Enter verified information. Do not include private credentials." />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[10px] text-[#9AA5B4]">{content.length.toLocaleString()} / 100,000 characters</p>
              <button disabled={saving} className="min-h-10 rounded-lg bg-[#D91E46] px-5 text-[10px] font-semibold tracking-wider text-white disabled:opacity-50">{saving ? "SAVING…" : "SAVE KNOWLEDGE"}</button>
            </div>
          </form>
          {notice && <p role="status" className="mt-4 rounded-lg border border-white/10 px-3 py-3 text-xs text-[#D5DCE5]">{notice}</p>}
        </section>

        <section className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Knowledge library</h2>
            <button onClick={() => void loadItems()} className="text-[10px] tracking-wider text-[#9AA5B4] hover:text-white">REFRESH</button>
          </div>
          <div className="mt-3 space-y-2">
            {loading ? <p className="py-8 text-center text-xs text-[#9AA5B4]">Loading knowledge…</p> :
              items.length === 0 ? <p className="rounded-xl border border-dashed border-white/20 px-4 py-8 text-center text-xs text-[#9AA5B4]">No knowledge records yet.</p> :
              items.map((item) => (
                <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.09] bg-[#171B21] p-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-xs font-semibold">{item.title}</h3>
                    <p className="mt-1 text-[10px] text-[#9AA5B4]">{item.sourceType} · {new Date(item.createdAt).toLocaleDateString()}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`text-[9px] font-semibold tracking-wider ${item.status === "INDEXED" ? "text-[#9AA5B4]" : "text-[#D91E46]"}`}>{item.status}</span>
                    {item.status !== "INDEXED" && <button disabled={indexing !== null} onClick={() => void indexItem(item.id)} className="rounded-md border border-white/15 px-3 py-2 text-[9px] tracking-wider hover:border-[#D91E46] disabled:opacity-50">{indexing === item.id ? "INDEXING…" : "INDEX"}</button>}
                  </div>
                </article>
              ))}
          </div>
        </section>
      </div>
    </main>
  );
}
