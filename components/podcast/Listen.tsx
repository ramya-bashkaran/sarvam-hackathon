"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { Panel } from "@/components/reader/Panel";
import { FRIEND, type Podcast } from "@/lib/podcast/types";
import { createClient } from "@/lib/supabase/client";
import type { ThemeKey } from "@/lib/themes";
import { usePlayer } from "./usePlayer";

interface Props {
  bookId: string;
  chapter: number;
  chapterTitle: string;
  language: "en" | "ta";
  outfit: ThemeKey;
  /** Goes straight to the player when the episode has already been made. */
  openSaved?: boolean;
  onClose: () => void;
}

/** A short episode to hear before reading: BookieBee and a curious friend. */
export function Listen({ bookId, chapter, chapterTitle, language: preferred, outfit, openSaved = false, onClose }: Props) {
  const [language, setLanguage] = useState(preferred);
  const [podcast, setPodcast] = useState<Podcast | null>(null);
  const [saved, setSaved] = useState<("en" | "ta")[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const work = useRef<AbortController | null>(null);

  const open = useCallback(async (language: "en" | "ta") => {
    setBusy(true);
    setProblem("");
    work.current = new AbortController();
    const { signal } = work.current;
    try {
      const response = await fetch("/api/podcast", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId, chapter, language }), signal,
      });
      const body = await response.json().catch(() => null);
      if (response.ok) setPodcast(body);
      else setProblem(body?.message ?? "We couldn't make the episode. Try again.");
    } catch {
      if (!signal.aborted) setProblem("We couldn't reach Readora. Check your connection and try again.");
    }
    if (!signal.aborted) setBusy(false);
  }, [bookId, chapter]);

  useEffect(() => {
    let current = true;
    void createClient().from("podcasts").select("language").eq("book_id", bookId).eq("chapter_position", chapter).then(({ data }) => {
      if (!current) return;
      const made = (data ?? []).map((row) => row.language as "en" | "ta");
      setSaved(made);
      if (openSaved && made.includes(preferred)) void open(preferred);
    });
    return () => {
      current = false;
      work.current?.abort();
    };
  }, [bookId, chapter, preferred, openSaved, open]);

  return (
    <Panel title="Listen first" onClose={onClose}>
      {podcast ? <Player podcast={podcast} outfit={outfit} onClose={onClose} /> : (
        <div className="stack">
          <div className="hosts"><Bee outfit={outfit} size={84} /><Friend size={84} /></div>
          <p>BookieBee and {FRIEND.en} talk about <strong>{chapterTitle}</strong> for a few minutes, without giving away what happens. They leave you with one question to carry into the chapter.</p>
          <label>
            Language
            <select value={language} disabled={busy} onChange={(e) => setLanguage(e.target.value as "en" | "ta")}>
              <option value="en">English</option>
              <option value="ta" lang="ta">தமிழ் (Tamil)</option>
            </select>
          </label>
          {problem && <p className="error" role="alert">{problem}</p>}
          <button className="button" disabled={busy} onClick={() => void open(language)}>{busy ? (saved.includes(language) ? "Opening…" : "Writing the episode…") : saved.includes(language) ? "Open the episode" : "Make the episode"}</button>
          <p className="muted small" role="status">{busy && !saved.includes(language) ? "This takes up to a minute. You can start reading, but keep this panel open." : "The hosts are AI voices from Sarvam."}</p>
        </div>
      )}
    </Panel>
  );
}

export const SPEEDS = [0.8, 1, 1.25, 1.5];

function Player({ podcast: { id, language, lines }, outfit, onClose }: { podcast: Podcast; outfit: ThemeKey; onClose: () => void }) {
  const { state, turn, speed, problem, play, pause, resume, changeSpeed } = usePlayer(`/api/podcast/${id}`, lines.length, undefined, 2);
  const list = useRef<HTMLOListElement>(null);
  const active = state !== "idle";
  const speaking = lines[turn].host;

  useEffect(() => {
    if (!active) return;
    list.current?.children[turn]?.scrollIntoView({ block: "nearest" });
  }, [turn, active]);

  const name = (host: "bee" | "friend") => (host === "bee" ? "BookieBee" : FRIEND[language]);
  return (
    <div className="stack">
      <div className="hosts">
        <span data-speaking={(state === "playing" && speaking === "bee") || undefined}><Bee outfit={outfit} size={84} /></span>
        <span data-speaking={(state === "playing" && speaking === "friend") || undefined}><Friend size={84} /></span>
      </div>
      <p className="center" role="status">
        {state === "loading" ? "Getting the next part ready…" : state === "done" ? "That's the episode. Enjoy the chapter!" : state === "idle" ? `${lines.length} parts` : `${name(speaking)} is speaking, part ${turn + 1} of ${lines.length}`}
      </p>
      <progress max={lines.length} value={state === "idle" ? 0 : state === "done" ? lines.length : turn + 1} aria-label="Parts played" />
      {problem && <p className="error" role="alert">{problem}</p>}
      <div className="row center">
        <button className="button quiet" disabled={turn === 0} onClick={() => void play(turn - 1)}>Back</button>
        {state === "playing" || state === "loading" ? <button className="button" onClick={pause}>Pause</button> : <button className="button" onClick={resume}>{state === "done" ? "Play again" : "Play"}</button>}
        <button className="button quiet" disabled={turn >= lines.length - 1} onClick={() => void play(turn + 1)}>Skip</button>
      </div>
      <label className="row center">
        Speed
        <select className="speed" value={speed} onChange={(e) => changeSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
        </select>
      </label>
      {state === "done" && <button className="button" onClick={onClose}>Start reading</button>}
      <h3>Transcript</h3>
      <ol className="transcript" ref={list} lang={language}>
        {lines.map((line, i) => (
          <li key={i} aria-current={active && i === turn ? "true" : undefined}><strong>{name(line.host)}</strong> {line.text}</li>
        ))}
      </ol>
    </div>
  );
}

/** Kavi, a small owl with headphones. */
function Friend({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <path d="M30 40 L26 16 L48 28 H72 L94 16 L90 40 Q100 64 90 92 Q78 112 60 112 Q42 112 30 92 Q20 64 30 40Z" fill="#7a5fb0" stroke="#24323a" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M42 78 Q60 66 78 78 Q80 104 60 106 Q40 104 42 78Z" fill="#d9ccf2" />
      <circle cx="46" cy="52" r="15" fill="#fff" stroke="#24323a" strokeWidth="2.5" />
      <circle cx="74" cy="52" r="15" fill="#fff" stroke="#24323a" strokeWidth="2.5" />
      <circle cx="48" cy="53" r="6" fill="#24323a" />
      <circle cx="72" cy="53" r="6" fill="#24323a" />
      <path d="M54 62 L66 62 L60 72Z" fill="#ffb03a" stroke="#24323a" strokeWidth="2" strokeLinejoin="round" />
      <path d="M22 54 Q22 8 60 8 Q98 8 98 54" fill="none" stroke="#24323a" strokeWidth="5" />
      <rect x="14" y="46" width="14" height="24" rx="6" fill="#ffb03a" stroke="#24323a" strokeWidth="2.5" />
      <rect x="92" y="46" width="14" height="24" rx="6" fill="#ffb03a" stroke="#24323a" strokeWidth="2.5" />
    </svg>
  );
}
