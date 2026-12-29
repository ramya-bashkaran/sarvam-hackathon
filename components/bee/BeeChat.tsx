"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Panel } from "@/components/reader/Panel";
import { answerParts, MAX_QUESTION, readSources, type BeeAction, type BeeMessage } from "@/lib/bee/types";
import { readEvents } from "@/lib/bee/events";
import { SayIt } from "@/components/voice/SayIt";
import { createClient } from "@/lib/supabase/client";
import type { ThemeKey } from "@/lib/themes";
import { Bee } from "./Bee";
import type { Language } from "@/lib/languages";
import { LanguageOptions } from "@/components/LanguagePicker";

/** Text the reader selected before opening BookieBee. With an action, it runs at once. */
export interface BeeAsk {
  action?: Exclude<BeeAction, "ask" | "summarise">;
  quote: string;
  paragraph: number;
}

interface Props {
  bookId: string;
  chapter: number;
  place: React.RefObject<number>;
  language: Language;
  isStudy: boolean;
  outfit: ThemeKey;
  ask: BeeAsk | null;
  onAsked: () => void;
  onGo: (chapter: number, paragraph: number) => void;
  onTalk: () => void;
  onClose: () => void;
}

type Message = Omit<BeeMessage, "id"> & { key: string; note?: string; error?: string; looking?: boolean; paragraph?: number; deep?: boolean };

const SAY: Record<BeeAction, string> = {
  ask: "", explain: "Explain this", simplify: "Make this simpler", summarise: "Summarise this chapter", translate: "Translate this",
};

export function BeeChat({ bookId, chapter, place, language: preferred, isStudy, outfit, ask, onAsked, onGo, onTalk, onClose }: Props) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [language, setLanguage] = useState(preferred);
  const [wholeBook, setWholeBook] = useState(false);
  const [question, setQuestion] = useState("");
  const [quoted, setQuoted] = useState<BeeAsk | null>(ask && !ask.action ? ask : null);
  const [busy, setBusy] = useState(false);
  const work = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  const send = useCallback(async (action: BeeAction, text: string, about: Omit<BeeAsk, "action"> | null, think = false) => {
    const controller = new AbortController();
    work.current = controller;
    setBusy(true);
    const key = crypto.randomUUID();
    const change = (part: (m: Message) => Partial<Message>) => setMessages((all) => (all ?? []).map((m) => (m.key === key ? { ...m, ...part(m) } : m)));
    const paragraph = about?.paragraph ?? place.current;
    setMessages((all) => [
      ...(all ?? []),
      { key: `${key}-q`, role: "reader", action, content: text || SAY[action], quote: about?.quote ?? "", sources: [], paragraph },
      { key, role: "bee", action, content: "", quote: "", sources: [], deep: think },
    ]);
    try {
      const response = await fetch("/api/bee", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ bookId, chapter, paragraph, action, question: text, quote: about?.quote ?? "", language, wholeBook, think }),
      });
      if (!response.ok || !response.body) {
        const { message } = await response.json().catch(() => ({ message: "" }));
        change(() => ({ error: message || "Something went wrong. Try again." }));
        return;
      }
      const finished = await readEvents(response.body, (event) => {
        if (event.type === "sources") change(() => ({ sources: event.sources }));
        else if (event.type === "text") change((m) => ({ content: m.content + event.text }));
        else if (event.type === "looking") change(() => ({ content: "", looking: true }));
        else if (event.type === "error") change(() => ({ error: event.message }));
        else if (event.partial) change(() => ({ note: "This chapter is very long, so this covers its first part." }));
        else if (event.cut) change(() => ({ note: "This answer was cut short. Ask BookieBee to go on." }));
      });
      if (!finished) change(() => ({ error: "The answer stopped early. Try again." }));
    } catch {
      if (!controller.signal.aborted) change(() => ({ error: "We lost the connection. Try again." }));
    } finally {
      if (work.current === controller) setBusy(false);
    }
  }, [bookId, chapter, language, place, wholeBook]);

  // Load this chapter's conversation, then run whatever the reader picked from the selection bar.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void createClient().from("bee_messages").select("id, role, action, content, quote, sources")
      .eq("book_id", bookId).eq("chapter_position", chapter).order("id", { ascending: false }).limit(40)
      .then(({ data }) => {
        const earlier = ((data ?? []) as BeeMessage[]).reverse().map(({ id, ...m }) => ({ ...m, key: String(id), sources: readSources(m.sources) }));
        // The reader may already have asked something while this was loading.
        setMessages((asked) => [...earlier, ...(asked ?? [])]);
        if (ask?.action) void send(ask.action, "", ask);
        if (ask) onAsked();
      });
  }, [ask, bookId, chapter, onAsked, send]);

  useEffect(() => () => work.current?.abort(), []);
  // Keep the braces: newer browsers return a value here, which React would treat as a clean-up function.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  /** Asks the same thing again: with more time to think, or because the first try failed. */
  function again({ action, content, quote, paragraph }: Message, think: boolean) {
    void send(action, action === "ask" ? content : "", quote ? { quote, paragraph: paragraph ?? place.current } : null, think);
  }

  /** A question that got no answer isn't saved, so the new try takes its place. */
  function retry(at: number) {
    const [asked, failed] = messages!.slice(at - 1, at + 1);
    setMessages((all) => (all ?? []).filter((m) => m.key !== asked.key && m.key !== failed.key));
    again(asked, failed.deep ?? false);
  }

  async function clear() {
    const { error } = await createClient().from("bee_messages").delete().eq("book_id", bookId).eq("chapter_position", chapter);
    if (!error) setMessages([]);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text || busy) return;
    void send("ask", text, quoted);
    setQuestion("");
    setQuoted(null);
  }

  return (
    <Panel title="BookieBee" onClose={onClose}>
      <div className="bee-options">
        <label><span className="sr-only">BookieBee answers in</span><LanguageOptions value={language} onChange={setLanguage} /></label>
        <label className="check"><input type="checkbox" checked={wholeBook} onChange={(e) => setWholeBook(e.target.checked)} />Allow spoilers</label>
      </div>
      {isStudy && <p className="muted small">BookieBee explains this book. It doesn&apos;t give medical advice.</p>}

      <div className="talk" aria-busy={busy}>
        {messages?.length === 0 && (
          <div className="talk-start">
            <Bee outfit={outfit} size={92} />
            <p>Ask me anything about this chapter, or select a passage and I&apos;ll explain it.</p>
          </div>
        )}
        {messages?.map((m, at) => (
          <div key={m.key} className={`message from-${m.role}`}>
            {m.quote && <q>{m.quote.length > 140 ? `${m.quote.slice(0, 140)}…` : m.quote}</q>}
            {m.role === "reader" ? <p>{m.content}</p> : (
              <>
                {!m.content && !m.error && <p className="muted" role="status">{m.looking ? "Looking in the book…" : "Thinking…"}</p>}
                <p>
                  {answerParts(m.content, m.sources).map((part, i) =>
                    "text" in part ? <span key={i}>{part.text}</span> : (
                      <button key={i} className="source" aria-label={`Go to the passage in chapter ${part.source.chapter + 1}, paragraph ${part.source.paragraph + 1}`} onClick={() => onGo(part.source.chapter, part.source.paragraph)}>
                        {part.source.chapter + 1}:{part.source.paragraph + 1}
                      </button>
                    ),
                  )}
                </p>
                {m.note && <p className="muted small">{m.note}</p>}
                {m.error && <p className="error" role="alert">{m.error}</p>}
                {m.error && !busy && at === messages.length - 1 && messages[at - 1]?.role === "reader" && <button className="link small" onClick={() => retry(at)}>Try again</button>}
                {!busy && at === messages.length - 1 && !m.error && !m.deep && (m.action === "ask" || m.action === "explain") && messages[at - 1]?.role === "reader" && (
                  <button className="link small deeper" onClick={() => again(messages[at - 1], true)}>Go deeper</button>
                )}
              </>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>

      <form className="ask" onSubmit={submit}>
        {quoted && (
          <p className="quoted"><q>{quoted.quote.length > 90 ? `${quoted.quote.slice(0, 90)}…` : quoted.quote}</q><button type="button" className="link" onClick={() => setQuoted(null)}>Remove</button></p>
        )}
        <div className="row tight">
          <input aria-label="Your question" placeholder="Ask about this chapter" maxLength={MAX_QUESTION} value={question} onChange={(e) => setQuestion(e.target.value)} />
          <button className="button" disabled={busy || !question.trim()}>Ask</button>
        </div>
        <div className="row spread">
          <SayIt language={language} about={{ bookId, chapter }} disabled={busy} onText={(text) => setQuestion((q) => `${q} ${text}`.trim().slice(0, MAX_QUESTION))} />
          <button type="button" className="link" disabled={busy} onClick={() => void send("summarise", "", null)}>Summarise this chapter</button>
          <button type="button" className="link" onClick={onTalk}>Talk it through</button>
          {Boolean(messages?.length) && <button type="button" className="link" disabled={busy} onClick={() => void clear()}>Clear</button>}
        </div>
      </form>
    </Panel>
  );
}
