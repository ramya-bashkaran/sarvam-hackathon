"use client";
import { useEffect, useState } from "react";
import { MOST_LINES, SIDE_NAMES, sidesFor, type Side, type SideAnswer } from "@/lib/side";
import { Panel } from "./Panel";

interface Props {
  bookId: string;
  chapter: number;
  /** The chapter, as it is in the book. */
  paragraphs: string[];
  lang?: "en" | "ta";
  /** Which paragraphs are on the open page. */
  showing: number[];
  onTurn: (by: -1 | 1) => void;
  onClose: () => void;
}

const FAILED = "We couldn't reach Readora. Check your connection and try again.";

/** The open page in another language or script. It follows the reader from page to page. */
export function SideBySide({ bookId, chapter, paragraphs, lang, showing, onTurn, onClose }: Props) {
  const sides = sidesFor(lang);
  const [into, setInto] = useState<Side>(sides[0]);
  const [made, setMade] = useState<Record<string, string>>({});
  /** The page and side that went wrong, so another page starts afresh. */
  const [trouble, setTrouble] = useState<{ page: string; message: string } | null>(null);
  const [tries, setTries] = useState(0);

  const shown = showing.slice(0, MOST_LINES);
  const page = `${into}:${shown.join()}`;
  const missing = shown.filter((p) => made[`${into}:${p}`] === undefined).join();
  const stuck = trouble?.page === page ? trouble.message : "";

  useEffect(() => {
    if (!missing || stuck) return;
    let current = true;
    // A short wait, so pages the reader only flicks past are never paid for.
    const timer = setTimeout(async () => {
      let message = FAILED;
      try {
        const response = await fetch("/api/side", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookId, chapter, into, paragraphs: missing.split(",").map(Number) }),
        });
        const body = (await response.json().catch(() => null)) as SideAnswer | null;
        if (response.ok && body) setMade((all) => ({ ...all, ...Object.fromEntries(body.lines.map((l) => [`${into}:${l.paragraph}`, l.text])) }));
        message = body?.message ?? (response.ok ? "" : "We couldn't do that. Try again.");
      } catch {}
      if (current && message) setTrouble({ page, message });
    }, 700);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [bookId, chapter, into, missing, page, stuck, tries]);

  return (
    <Panel title="Side by side" className="side" onClose={onClose}>
      {sides.length > 1 && (
        <div className="tabs" role="group" aria-label="Show this page in">
          {sides.map((s) => <button key={s} aria-pressed={into === s} onClick={() => setInto(s)}>{SIDE_NAMES[s]}</button>)}
        </div>
      )}
      <div className="side-lines" aria-live="polite" aria-busy={Boolean(missing) && !stuck}>
        {!shown.length && <p className="muted">Turn to a page with text, and it will appear here in {SIDE_NAMES[into]}.</p>}
        {shown.map((p) => {
          const text = made[`${into}:${p}`];
          return (
            <div key={p}>
              {text !== paragraphs[p] && <p className="side-original" lang={lang}>{paragraphs[p]}</p>}
              {text !== undefined ? <p lang={into === "letters" ? "ta-Latn" : into}>{text}</p> : <p className="muted">{stuck ? "Not ready." : "Working on it…"}</p>}
            </div>
          );
        })}
      </div>
      {stuck && <p className="error" role="alert">{stuck} <button className="link" onClick={() => { setTrouble(null); setTries(tries + 1); }}>Try again</button></p>}
      <div className="side-turn row spread">
        <button className="button quiet" onClick={() => onTurn(-1)}>Previous page</button>
        <button className="button quiet" onClick={() => onTurn(1)}>Next page</button>
      </div>
      <p className="muted small">{into === "letters" ? "Written by a machine, so some sounds may be off." : "Translated by a machine, so some lines may be off. The book has the last word."}</p>
    </Panel>
  );
}
