"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";

type Citation = { reference: string; knowledgeItemId: string; title: string; sourceUrl?: string | null };
type Message = { role: "USER" | "ASSISTANT"; content: string; citations?: Citation[]; handover?: boolean };

export default function RamseyChat() {
  const [messages, setMessages] = useState<Message[]>([
    { role: "ASSISTANT", content: "Hello, I’m RAMSEY. Ask me about the verified information available in this business workspace." }
  ]);
  const [draft, setDraft] = useState("");
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    setDraft("");
    setError("");
    setMessages((current) => [...current, { role: "USER", content: message }]);
    setBusy(true);
    try {
      const response = await fetch("/api/ramsey/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, ...(sessionId ? { sessionId } : {}) })
      });
      const data = await response.json() as {
        sessionId?: string; answer?: string; citations?: Citation[]; handover?: boolean; error?: string
      };
      if (!response.ok) throw new Error(data.error || "RAMSEY is temporarily unavailable.");
      if (data.sessionId) setSessionId(data.sessionId);
      setMessages((current) => [...current, {
        role: "ASSISTANT",
        content: data.answer || "I could not prepare a response.",
        citations: data.citations || [],
        handover: data.handover
      }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Message could not be sent.");
    } finally {
      setBusy(false);
      requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
    }
  }

  function newConversation() {
    setMessages([{ role: "ASSISTANT", content: "A new conversation is ready. Ask me about the verified information in this workspace." }]);
    setSessionId(undefined);
    setError("");
    setDraft("");
  }

  return (
    <main className="flex min-h-[calc(100dvh-1px)] flex-col bg-[#0F1216] text-[#F5F7FA]">
      <header className="flex min-h-[72px] items-center justify-between border-b border-white/[0.09] px-4 sm:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-[10px] font-semibold tracking-wider">RA</div>
          <div><p className="text-xs font-semibold tracking-[0.14em]">RAMSEY AI</p><p className="mt-1 text-[9px] tracking-[0.12em] text-[#9AA5B4]">BOTNEXA · BUSINESS ASSISTANT</p></div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={newConversation} disabled={busy} className="rounded-lg border border-white/15 px-3 py-2 text-[9px] tracking-wider text-[#C6CDD7] hover:border-[#D91E46] disabled:opacity-40">NEW CHAT</button>
          <Link href="/workspace" className="text-[10px] tracking-wider text-[#9AA5B4] hover:text-white">DASHBOARD</Link>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4">
        <div className="flex-1 space-y-5 py-6 sm:py-9">
          <div className="mb-7 text-center">
            <p className="text-[9px] tracking-[0.2em] text-[#9AA5B4]">VERIFIED BUSINESS KNOWLEDGE</p>
            <h1 className="mt-2 text-xl font-semibold">How can RAMSEY help?</h1>
            <p className="mt-2 text-xs text-[#9AA5B4]">Answers are grounded in this workspace’s indexed sources.</p>
          </div>
          {messages.map((message, index) => (
            <article key={index} className={`flex ${message.role === "USER" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[80%] ${message.role === "USER" ? "bg-[#252B34]" : "border border-white/[0.09] bg-[#171B21]"}`}>
                <p className="mb-2 text-[9px] font-semibold tracking-[0.14em] text-[#9AA5B4]">{message.role === "USER" ? "YOU" : "RAMSEY"}</p>
                <p className="whitespace-pre-wrap text-sm leading-6 text-[#E8ECF2]">{message.content}</p>
                {message.citations && message.citations.length > 0 && (
                  <div className="mt-3 border-t border-white/10 pt-2">
                    <p className="mb-2 text-[9px] tracking-wider text-[#9AA5B4]">SOURCES</p>
                    <div className="flex flex-wrap gap-2">
                      {message.citations.map((citation) => (
                        <span key={citation.reference} className="rounded-md border border-white/10 px-2 py-1 text-[9px] text-[#C6CDD7]">{citation.reference} · {citation.title}</span>
                      ))}
                    </div>
                  </div>
                )}
                {message.handover && <p className="mt-3 border-t border-[#D91E46]/30 pt-2 text-[10px] text-[#E7A0B0]">Human confirmation recommended · This answer could not be verified from available sources.</p>}
              </div>
            </article>
          ))}
          {busy && <div className="flex justify-start"><div className="rounded-xl border border-white/10 bg-[#171B21] px-4 py-3 text-xs text-[#9AA5B4]">RAMSEY is preparing a verified response…</div></div>}
          {error && <p role="alert" className="rounded-lg border border-[#D91E46]/30 bg-[#D91E46]/[0.06] px-3 py-3 text-xs text-[#F0B8C5]">{error}</p>}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={sendMessage} className="sticky bottom-0 border-t border-white/[0.09] bg-[#0F1216] py-4">
          <div className="flex items-end gap-2 rounded-xl border border-white/15 bg-[#171B21] p-2 focus-within:border-[#D91E46]/70">
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} rows={2} placeholder="Message RAMSEY…" className="max-h-36 min-h-12 flex-1 resize-y bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-[#737F8F]" />
            <button type="submit" disabled={busy || !draft.trim()} className="mb-1 min-h-10 rounded-lg bg-[#D91E46] px-4 text-[10px] font-semibold tracking-wider text-white disabled:cursor-not-allowed disabled:opacity-40">{busy ? "WAIT…" : "SEND"}</button>
          </div>
          <div className="mt-2 flex justify-between px-1 text-[9px] text-[#778291]"><span>RAMSEY uses verified workspace sources only.</span><span>{draft.length}/4000</span></div>
        </form>
      </section>
    </main>
  );
}
