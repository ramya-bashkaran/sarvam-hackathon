"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { WordReview } from "@/lib/recall/types";
import { createClient } from "@/lib/supabase/client";

interface Props {
  ready: WordReview[];
  /** The chapter to learn new words from. */
  source: { bookId: string; chapter: number } | null;
  /** Where the reader picks that chapter. Hidden while they practise. */
  children: React.ReactNode;
  preferred: "en" | "ta";
}

const wordLanguage = (word: string) => (/\p{Script=Tamil}/u.test(word) ? "ta" : "en");

/** Flashcards for words from the reader's books. */
export function WordCards({ ready, source, preferred, children }: Props) {
  const router = useRouter();
  const [deck, setDeck] = useState<WordReview[] | null>(null);
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const [known, setKnown] = useState(0);
  const [language, setLanguage] = useState(preferred);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const focus = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (deck) focus.current?.focus(); }, [deck, at]);

  const begin = (words: WordReview[]) => {
    setDeck(words);
    setAt(0);
    setKnown(0);
    setShown(false);
  };

  async function learn() {
    setBusy(true);
    setProblem("");
    try {
      const response = await fetch("/api/words", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...source, language }) });
      const body = await response.json().catch(() => null);
      if (response.ok) begin(body.words);
      else setProblem(body?.message ?? "We couldn't get those words. Try again.");
    } catch {
      setProblem("We couldn't reach Readora. Check your connection and try again.");
    }
    setBusy(false);
  }

  async function mark(knew: boolean) {
    if (!deck || busy) return;
    setBusy(true);
    setProblem("");
    const { error } = await createClient().rpc("mark_word", { review: deck[at].id, knew });
    if (error) setProblem("We couldn't save that. Try again.");
    else {
      if (knew) setKnown(known + 1);
      setShown(false);
      setAt(at + 1);
      if (at + 1 === deck.length) router.refresh();
    }
    setBusy(false);
  }

  if (!deck) {
    return (
      <div className="stack">
        {ready.length > 0 && (
          <>
            <p><strong>{ready.length === 1 ? "1 word is ready." : `${ready.length} words are ready.`}</strong></p>
            <button className="button" disabled={busy} onClick={() => begin(ready)}>Practise words</button>
          </>
        )}
        {source && (
          <>
            {children}
            <label>
              Meanings in
              <select value={language} disabled={busy} onChange={(e) => setLanguage(e.target.value as "en" | "ta")}>
                <option value="en">English</option>
                <option value="ta" lang="ta">தமிழ் (Tamil)</option>
              </select>
            </label>
            <button className={ready.length ? "button quiet" : "button"} disabled={busy} onClick={() => void learn()}>{busy ? "Picking words…" : "Learn this chapter's words"}</button>
            {busy && <p className="muted small" role="status">BookieBee is picking words from your chapter. This can take half a minute the first time.</p>}
          </>
        )}
        {problem && <p className="error" role="alert">{problem}</p>}
      </div>
    );
  }

  const word = deck[at];
  if (!word) {
    return (
      <div className="stack">
        <h3 ref={focus} tabIndex={-1}>You knew {known} of {deck.length}</h3>
        <p>Words you know come back after 1, 3, 7 and 21 days. The others come back tomorrow.</p>
        <div className="row">
          <button className="button quiet" onClick={() => begin(deck)}>Go through them again</button>
          <button className="button quiet" onClick={() => setDeck(null)}>Done</button>
        </div>
      </div>
    );
  }
  return (
    <div className="stack flashcard">
      <p className="muted small">Word {at + 1} of {deck.length}</p>
      <progress max={deck.length} value={at} aria-label="Words finished" />
      <h3 ref={focus} tabIndex={-1} lang={wordLanguage(word.word)}>{word.word}</h3>
      {shown ? (
        <>
          <p className="meaning" role="status" lang={word.language}>{word.meaning}</p>
          {word.clue && <p className="muted small" lang={word.language}>{word.clue}</p>}
          <div className="row">
            <button className="button" disabled={busy} onClick={() => void mark(true)}>I knew it</button>
            <button className="button quiet" disabled={busy} onClick={() => void mark(false)}>Not yet</button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">Say the meaning to yourself, then check.</p>
          <button className="button" onClick={() => setShown(true)}>Show the meaning</button>
        </>
      )}
      {problem && <p className="error" role="alert">{problem}</p>}
    </div>
  );
}
