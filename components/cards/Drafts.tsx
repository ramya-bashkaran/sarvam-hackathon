"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CardDraft } from "@/lib/cards/types";
import { CardMaker } from "./CardMaker";

export interface WaitingDraft {
  talkId: string;
  language: "en" | "ta";
  bookTitle: string;
  draft: CardDraft;
}

/** Drafts the reader hasn't kept or discarded yet. */
export function Drafts({ drafts }: { drafts: WaitingDraft[] }) {
  const router = useRouter();
  const [open, setOpen] = useState("");
  return (
    <section className="stack">
      <h2>Waiting for you</h2>
      <ul className="stack">
        {drafts.map(({ talkId, language, bookTitle, draft }) => (
          <li key={talkId} className="card">
            {open === talkId ? (
              <CardMaker talkId={talkId} language={language} saved={draft} onDone={() => router.refresh()} />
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
