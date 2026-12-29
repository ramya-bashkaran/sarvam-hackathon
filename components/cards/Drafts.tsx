"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CardDraft } from "@/lib/cards/types";
import { CardMaker } from "./CardMaker";
import type { Language } from "@/lib/languages";

export interface WaitingDraft {
  talkId: string;
  language: Language;
  bookTitle: string;
  chapter: number;
  /** Null for a conversation that hasn't been turned into a card yet. */
  draft: CardDraft | null;
}

/** Drafts and conversations the reader hasn't decided about yet. */
export function Drafts({ drafts }: { drafts: WaitingDraft[] }) {
  const router = useRouter();
  const [open, setOpen] = useState("");
  const [problem, setProblem] = useState("");

  async function decline(talkId: string) {
    const { error } = await createClient().from("talks").update({ card_settled_at: new Date().toISOString() }).eq("id", talkId);
    if (error) return setProblem("We couldn't do that. Try again.");
    router.refresh();
  }

  return (
    <section className="stack">
      <h2>Waiting for you</h2>
      {problem && <p className="error" role="alert">{problem}</p>}
      <ul className="stack">
        {drafts.map(({ talkId, language, bookTitle, chapter, draft }) => (
          <li key={talkId} className="card">
            {open === talkId ? (
              <CardMaker talkId={talkId} language={language} saved={draft ?? undefined} onDone={() => router.refresh()} />
            ) : !draft ? (
              <div className="row spread">
                <p><strong>Your conversation about chapter {chapter + 1}</strong><br /><span className="muted small">{bookTitle}</span></p>
                <div className="row">
                  <button className="button quiet" onClick={() => setOpen(talkId)}>Make a card</button>
                  <button className="link" onClick={() => void decline(talkId)}>No thanks</button>
                </div>
              </div>
            ) : (
              <div className="row spread">
                <p><strong lang={language}>{draft.fields.name}</strong><br /><span className="muted small">{bookTitle}</span></p>
                <button className="button quiet" onClick={() => setOpen(talkId)}>Look at this draft</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
