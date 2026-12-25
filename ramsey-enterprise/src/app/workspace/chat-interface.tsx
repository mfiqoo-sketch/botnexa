"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";

type Citation = { reference: string; knowledgeItemId: string; title: string; sourceUrl?: string | null };
type Message = { role: "USER" | "ASSISTANT"; content: string; citations?: Citation[]; handover?: boolean; createdAt?: string };
type Conversation = { id: string; updatedAt: string; messageCount: number; lastMessage: { content: string; role: string; createdAt: string } | null };

function safeSourceUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

export default function RemsyChat() {
  const [messages, setMessages] = useState<Message[]>([
    { role: "ASSISTANT", content: "Hello, I’m Remsy. Ask me about the verified information available in this business workspace." }
  ]);
  const [draft, setDraft] = useState("");
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<Conversation[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  async function loadHistory() {
    setHistoryBusy(true);
    setError("");
    try {
      const response = await fetch("/api/ramsey/conversations");
      const data = await response.json() as { items?: Conversation[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Conversation history could not be loaded.");
      setHistory(data.items || []);
      setHistoryOpen(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Conversation history could not be loaded.");
    } finally {
      setHistoryBusy(false);
    }
  }

  async function openConversation(id: string) {
    setHistoryBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/ramsey/conversations/${encodeURIComponent(id)}`);
      const data = await response.json() as {
        item?: { id: string; messages: Array<{ role: string; content: string; citations: unknown; createdAt: string }> };
        error?: string;
      };
      if (!response.ok || !data.item) throw new Error(data.error || "Conversation could not be loaded.");
      setSessionId(data.item.id);
      setMessages(data.item.messages
        .filter((message) => message.role === "USER" || message.role === "ASSISTANT")
        .map((message) => ({
          role: message.role as "USER" | "ASSISTANT",
          content: message.content,
          citations: Array.isArray(message.citations) ? message.citations as Citation[] : [],
          createdAt: message.createdAt
        })));
      setHistoryOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Conversation could not be loaded.");
    } finally {
      setHistoryBusy(false);
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    setDraft("");
    setError("");
    setMessages((current) => [...current, { role: "USER", content: message, createdAt: new Date().toISOString() }]);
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
      if (!response.ok) throw new Error(data.error || "Remsy is temporarily unavailable.");
      if (data.sessionId) setSessionId(data.sessionId);
      setMessages((current) => [...current, {
        role: "ASSISTANT",
        content: data.answer || "I could not prepare a response.",
        citations: data.citations || [],
        handover: data.handover,
        createdAt: new Date().toISOString()
      }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Message could not be sent.");
    } finally {
      setBusy(false);
      requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
    }
  }

  async function copyResponse(index: number, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex((current) => current === index ? null : current), 1800);
    } catch {
      setError("Copy is unavailable in this browser. Select the response text and copy it manually.");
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
          <div><p className="text-xs font-semibold tracking-[0.14em]">Remsy AI</p><p className="mt-1 hidden text-[9px] tracking-[0.12em] text-[#9AA5B4] sm:block">BOTNEXA · BUSINESS ASSISTANT</p></div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => void loadHistory()} disabled={busy || historyBusy} className="rounded-lg border border-white/15 px-3 py-2 text-[9px] tracking-wider text-[#C6CDD7] hover:border-[#D91E46] disabled:opacity-40">{historyBusy ? "LOADING…" : "HISTORY"}</button>
          <button onClick={newConversation} disabled={busy} className="rounded-lg border border-white/15 px-3 py-2 text-[9px] tracking-wider text-[#C6CDD7] hover:border-[#D91E46] disabled:opacity-40">NEW CHAT</button>
          <Link href="/workspace" className="text-[10px] tracking-wider text-[#9AA5B4] hover:text-white">DASHBOARD</Link>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4">
        {historyOpen && (
          <aside className="mt-5 rounded-xl border border-white/10 bg-[#171B21] p-3">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] font-semibold tracking-[0.16em] text-[#C6CDD7]">CONVERSATION HISTORY</p>
              <button onClick={() => setHistoryOpen(false)} className="text-[10px] text-[#9AA5B4] hover:text-white">CLOSE</button>
            </div>
            {history.length === 0 ? (
              <p className="py-4 text-xs text-[#9AA5B4]">No saved conversations yet.</p>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {history.map((conversation) => (
                  <button key={conversation.id} onClick={() => void openConversation(conversation.id)} disabled={historyBusy}
                    className="block w-full rounded-lg border border-white/[0.07] px-3 py-3 text-left hover:border-[#D91E46]/60 disabled:opacity-50">
                    <span className="block truncate text-xs text-[#E8ECF2]">{conversation.lastMessage?.content || "Empty conversation"}</span>
                    <span className="mt-1 block text-[9px] text-[#8994A3]">{new Date(conversation.updatedAt).toLocaleString()} · {conversation.messageCount} messages</span>
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}
        <div className="flex-1 space-y-5 py-6 sm:py-9">
          <div className="mb-7 text-center">
            <p className="text-[9px] tracking-[0.2em] text-[#9AA5B4]">VERIFIED BUSINESS KNOWLEDGE</p>
            <h1 className="mt-2 text-xl font-semibold">How can Remsy help?</h1>
            <p className="mt-2 text-xs text-[#9AA5B4]">Answers are grounded in this workspace’s indexed sources.</p>
          </div>
          {messages.map((message, index) => (
            <article key={index} className={`flex ${message.role === "USER" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[80%] ${message.role === "USER" ? "bg-[#252B34]" : "border border-white/[0.09] bg-[#171B21]"}`}>
                <p className="mb-2 text-[9px] font-semibold tracking-[0.14em] text-[#9AA5B4]">{message.role === "USER" ? "YOU" : "Remsy"}</p>
                <p className="whitespace-pre-wrap text-sm leading-6 text-[#E8ECF2]">{message.content}</p>
                {message.role === "ASSISTANT" && (
                  <button type="button" onClick={() => void copyResponse(index, message.content)} className="mt-3 rounded-md border border-white/10 px-2 py-1 text-[9px] tracking-wider text-[#9AA5B4] hover:border-[#D91E46]/60 hover:text-white">
                    {copiedIndex === index ? "COPIED" : "COPY RESPONSE"}
                  </button>
                )}
                {message.createdAt && <p className="mt-2 text-right text-[9px] text-[#778291]">{new Date(message.createdAt).toLocaleTimeString()}</p>}
                {message.citations && message.citations.length > 0 && (
                  <div className="mt-3 border-t border-white/10 pt-2">
                    <p className="mb-2 text-[9px] tracking-wider text-[#9AA5B4]">SOURCES</p>
                    <div className="flex flex-wrap gap-2">
                      {message.citations.map((citation) => {
                        const sourceUrl = safeSourceUrl(citation.sourceUrl);
                        return sourceUrl ? (
                          <a key={citation.reference} href={sourceUrl} target="_blank" rel="noopener noreferrer" className="rounded-md border border-white/10 px-2 py-1 text-[9px] text-[#C6CDD7] hover:border-[#D91E46]/60 hover:text-white">{citation.reference} · {citation.title}</a>
                        ) : (
                          <span key={citation.reference} className="rounded-md border border-white/10 px-2 py-1 text-[9px] text-[#C6CDD7]">{citation.reference} · {citation.title}</span>
                        );
                      })}
                    </div>
                  </div>
                )}
                {message.handover && <p className="mt-3 border-t border-[#D91E46]/30 pt-2 text-[10px] text-[#E7A0B0]">Human confirmation recommended · This answer could not be verified from available sources.</p>}
              </div>
            </article>
          ))}
          {busy && <div className="flex justify-start"><div className="rounded-xl border border-white/10 bg-[#171B21] px-4 py-3 text-xs text-[#9AA5B4]">Remsy is preparing a verified response…</div></div>}
          {error && <p role="alert" className="rounded-lg border border-[#D91E46]/30 bg-[#D91E46]/[0.06] px-3 py-3 text-xs text-[#F0B8C5]">{error}</p>}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={sendMessage} className="sticky bottom-0 border-t border-white/[0.09] bg-[#0F1216] py-4">
          <div className="flex items-end gap-2 rounded-xl border border-white/15 bg-[#171B21] p-2 focus-within:border-[#D91E46]/70">
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} rows={2} placeholder="Message Remsy…" className="max-h-36 min-h-12 flex-1 resize-y bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-[#737F8F]" />
            <button type="submit" disabled={busy || !draft.trim()} className="mb-1 min-h-10 rounded-lg bg-[#D91E46] px-4 text-[10px] font-semibold tracking-wider text-white disabled:cursor-not-allowed disabled:opacity-40">{busy ? "WAIT…" : "SEND"}</button>
          </div>
          <div className="mt-2 flex justify-between px-1 text-[9px] text-[#778291]"><span>Remsy uses verified workspace sources only.</span><span>{draft.length}/4000</span></div>
        </form>
      </section>
    </main>
  );
}
