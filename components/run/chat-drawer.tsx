"use client";

import { useEffect, useRef, useState } from "react";
import { splitReply } from "@/lib/chat-notes";
import { postJson } from "@/lib/client/api";
import type { BusinessFacts } from "@/lib/schema";
import ThoughtLine from "@/components/reactbits/ThoughtLine";
import { PageChip } from "./context";

type Message = { role: "user" | "assistant"; content: string; notes?: string[] };
const PROMPTS = ["What documents do I need?", "How much is the bid security, and am I exempt?", "Draft a cover letter"];
const MAX_HISTORY = 20;

export function ChatDrawer({ hash, facts, lotId, onClose }: { hash: string; facts: BusinessFacts; lotId?: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { dialog.current?.show(); }, []);
  // iOS slides the keyboard over the page without resizing it, which would hide the question box. Follow the visible part instead.
  useEffect(() => {
    const visible = window.visualViewport;
    if (!visible) return;
    const fit = () => { if (dialog.current) Object.assign(dialog.current.style, { top: `${visible.offsetTop}px`, height: `${visible.height}px` }); };
    fit();
    visible.addEventListener("resize", fit);
    visible.addEventListener("scroll", fit);
    return () => {
      visible.removeEventListener("resize", fit);
      visible.removeEventListener("scroll", fit);
    };
  }, []);
  // Braces matter: Chrome returns a promise from scrollIntoView, and React would call it as a cleanup.
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);

  const send = async (content: string) => {
    if (!content.trim() || busy) return;
    const history: Message[] = [...messages, { role: "user", content: content.trim() }];
    const reply = (text: string) => setMessages([...history, { role: "assistant", ...splitReply(text) }]);
    reply("");
    setDraft("");
    setBusy(true);
    try {
      const response = await postJson("/api/chat", { hash, facts, lotId, messages: history.slice(-MAX_HISTORY).filter((item) => item.content).map(({ role, content: said }) => ({ role, content: said })) });
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      let text = "";
      for (let part = await reader.read(); !part.done; part = await reader.read()) reply((text += part.value));
      if (!splitReply(text).content) reply("I couldn't find an answer to that in this tender.");
    } catch (error) {
      reply(error instanceof Error ? error.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} aria-label="Chat about this tender" onKeyDown={(event) => event.key === "Escape" && onClose()} className="fixed bottom-auto left-auto right-0 top-0 z-40 m-0 flex h-dvh max-h-none w-full max-w-md flex-col border-l bg-bg text-ink">
      <div className="flex items-center justify-between border-b px-4 py-3"><h2 className="font-semibold">Ask about this tender</h2><button type="button" className="btn" onClick={onClose}>Close</button></div>
      <div className="flex-1 overflow-y-auto overscroll-contain p-4" aria-live="polite">
        {!messages.length && <><p className="text-ink-2">Answers come from this tender, with the page. Your message and your answers go to the model for the reply and aren&apos;t stored.</p>
          <div className="mt-4 flex flex-col items-start gap-2">{PROMPTS.map((prompt) => <button key={prompt} type="button" className="btn whitespace-normal py-2 text-left" onClick={() => void send(prompt)}>{prompt}</button>)}</div></>}
        {messages.map((message, i) => (
          <div key={i} className={`mb-4 whitespace-pre-wrap ${message.role === "user" ? "ml-10 border bg-surface p-3" : ""}`}>
            {Boolean(message.notes?.length) && (
              <ul className="mono mb-2 grid gap-1 border-b pb-2 text-sm text-ink-2">{message.notes!.map((note, step) => <li key={step} className="flex gap-2"><span aria-hidden>→</span>{note}</li>)}</ul>
            )}
            {message.content ? <WithPages text={message.content} /> : <ThoughtLine label="Checking the tender" glyph="dot" collapsible={false} showTimer={false} fontSize={15} />}
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="flex gap-2 border-t p-4 pb-[max(16px,env(safe-area-inset-bottom))]" onSubmit={(event) => { event.preventDefault(); void send(draft); }}>
        <input className="field min-w-0 flex-1" value={draft} maxLength={1000} enterKeyHint="send" onChange={(event) => setDraft(event.target.value)} placeholder="Ask a question" aria-label="Your question" />
        <button className="btn btn-primary" disabled={busy || !draft.trim()}>Ask</button>
      </form>
    </dialog>
  );
}

/** Plain text only; [p. 3], [p. 3, 5] and [p. 3, p. 5] become page chips. */
function WithPages({ text }: { text: string }) {
  return text.replace(/\*\*/g, "").split(/(\[pp?\.\s*\d+(?:\s*[,–-]\s*(?:pp?\.\s*)?\d+)*\])/g).map((part, i) =>
    i % 2 ? <span key={i}>{(part.match(/\d+/g) ?? []).map((page) => <PageChip key={page} page={Number(page)} label={`Page ${page}`} />)}</span> : part);
}
