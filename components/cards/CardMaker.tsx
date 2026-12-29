"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { EMPTY_CARD, type CardDraft, type CardFields } from "@/lib/cards/types";
import { CardRecall } from "@/components/practise/CardRecall";
import { CardFieldsForm } from "./CardFieldsForm";
import type { Language } from "@/lib/languages";

const BLANK: CardDraft = { fields: EMPTY_CARD, source: null, links: [] };

interface Props {
  talkId: string;
  language: Language;
  /** A draft that is already saved. Without one, BookieBee writes it now. */
  saved?: CardDraft;
  /** Hears the new card's id, or null when the reader chose not to keep one. */
  onDone?: (cardId: string | null) => void;
  /** Hears that the reader tried the new card. */
  onUsed?: () => void;
}

/** Shows BookieBee's draft. It becomes a card only when the reader keeps it. */
export function CardMaker({ talkId, language, saved, onDone, onUsed }: Props) {
  const [draft, setDraft] = useState<CardDraft | null>(saved ?? null);
  const [dropped, setDropped] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const [ended, setEnded] = useState<{ id: string } | "discarded" | null>(null);

  const [trying, setTrying] = useState(false);
  const top = useRef<HTMLElement>(null);

  /** Returns the draft, or a message to show. */
  const write = useCallback(async (signal?: AbortSignal): Promise<CardDraft | string> => {
    try {
      const response = await fetch(`/api/talk/${talkId}/card`, { method: "POST", signal });
      const body = await response.json().catch(() => ({}));
      return response.ok ? (body as CardDraft) : body.message || "Something went wrong. Try again.";
    } catch {
      return "We lost the connection. Try again.";
    }
  }, [talkId]);

  const settle = (result: CardDraft | string) => {
    if (typeof result === "string") setProblem(result);
    else setDraft(result);
  };

  useEffect(() => {
    if (saved) return;
    // A short wait, so React's double run in development doesn't pay for two drafts.
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const result = await write(controller.signal);
      if (!controller.signal.aborted) settle(result);
    }, 50);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [saved, write]);

  // The card is what the reader has been waiting for, so bring it into view.
  useEffect(() => {
    if (draft && !saved) top.current?.scrollIntoView({ block: "start" });
  }, [draft, saved]);

  async function keep(fields: CardFields): Promise<string | null> {
    const links = (draft?.links ?? []).filter((l) => !dropped.includes(l.id)).map(({ id, reason }) => ({ id, reason }));
    const { data, error } = await createClient().rpc("keep_card", { talk: talkId, card: fields, source: draft?.source?.paragraph ?? null, links });
    if (error) return error.code === "23505" ? "You already kept a card from this conversation." : "We couldn't save your card. Try again.";
    setEnded({ id: data as string });
    onDone?.(data as string);
    return null;
  }

  async function discard() {
    const supabase = createClient();
    const [draftGone, settled] = await Promise.all([
      supabase.from("card_drafts").delete().eq("talk_id", talkId),
      supabase.from("talks").update({ card_settled_at: new Date().toISOString() }).eq("id", talkId),
    ]);
    if (draftGone.error || settled.error) return setProblem("We couldn't discard that. Try again.");
    setEnded("discarded");
    onDone?.(null);
  }

  if (ended === "discarded") return <p className="notice" role="status">No card this time. Your conversation is still saved.</p>;
  if (ended) {
    return (
      <div className="stack">
        <div className="notice stack tight">
          <p role="status"><strong>Card kept.</strong> BookieBee will bring it back tomorrow, then less and less often, so you remember it.</p>
          <div className="row">
            {!trying && <button className="button" onClick={() => setTrying(true)}>Try it now</button>}
            <Link href={`/library/cards/${ended.id}`}>See your card</Link>
          </div>
        </div>
        {trying && <CardRecall cardId={ended.id} onAnswered={() => onUsed?.()} />}
      </div>
    );
  }
  if (!draft) {
    return problem ? (
      <div className="notice stack" role="alert">
        <p>{problem}</p>
        <div className="row">
          <button className="button" onClick={() => { setProblem(""); void write().then(settle); }}>Try again</button>
          <button className="button quiet" onClick={() => setDraft(BLANK)}>Write it myself</button>
        </div>
      </div>
    ) : (
      <p className="notice" role="status">BookieBee is turning your conversation into a card…</p>
    );
  }
  const suggested = draft !== BLANK;
  return (
    <section ref={top} className="stack" aria-labelledby={`make-${talkId}`}>
      <div>
        <h3 id={`make-${talkId}`}>Your card</h3>
        <p className="muted small">{suggested ? "BookieBee wrote this from your conversation. Change anything, then keep it if it's useful." : "Write down the idea you want to keep."}</p>
      </div>
      <CardFieldsForm
        initial={draft.fields} language={language} saveLabel="Keep this card" askExample={suggested} onSave={keep}
        actions={<button type="button" className="link" onClick={() => void discard()}>Discard</button>}
      >
        {draft.source && (
          <figure className="card-source">
            <figcaption>From the book</figcaption>
            <blockquote>{draft.source.quote}</blockquote>
          </figure>
        )}
        {draft.links.length > 0 && (
          <fieldset className="card-links">
            <legend>Links to your other cards</legend>
            {draft.links.map((link) => (
              <label key={link.id} className="check">
                <input type="checkbox" checked={!dropped.includes(link.id)} onChange={(e) => setDropped((now) => e.target.checked ? now.filter((id) => id !== link.id) : [...now, link.id])} />
                <span><strong>{link.name}</strong>{link.reason && `: ${link.reason}`}</span>
              </label>
            ))}
          </fieldset>
        )}
        {problem && <p className="error" role="alert">{problem}</p>}
      </CardFieldsForm>
    </section>
  );
}
