"use client";
import { useRef, useState, type FormEvent } from "react";
import { fits } from "@/lib/games/numbers";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";

interface Reply { say: "yes" | "no" | "again" | "stop"; missed?: string[]; end?: Won }

export function Builder({ game, onEnd }: { game: Extract<Game, { kind: "builder" }>; onEnd: (won: Won) => void }) {
  const { letters, need } = game.puzzle;
  const [found, setFound] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [missed, setMissed] = useState<string[] | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const word = text.trim().toLowerCase();
  const spare = [...word];
  const used = letters.map((l) => {
    const i = spare.indexOf(l);
    if (i >= 0) spare.splice(i, 1);
    return i >= 0;
  });

  async function send(what: string | null) {
    setBusy(true);
    setProblem("");
    setNote("");
    const { data, error } = await createClient().rpc("build_word", { game: game.id, ...(what && { word: what }) });
    setBusy(false);
    if (error) return setProblem("We couldn't check that. Try again.");
    const reply = data as Reply;
    if (reply.say === "yes") setFound((all) => [...all, what!]);
    if (reply.say === "no") setProblem(`${what!.toUpperCase()} isn't in our word list.`);
    else setNote(reply.say === "again" ? "You have that one." : reply.say === "yes" ? `${what!.toUpperCase()} counts.` : "");
    if (reply.say !== "no") setText("");
    if (reply.end) {
      setMissed(reply.missed ?? []);
      onEnd(reply.end);
    }
  }

  function add(event: FormEvent) {
    event.preventDefault();
    input.current?.focus();
    if (busy) return;
    if (word.length < 3) return setProblem("Use three letters or more.");
    if (!fits(word, letters)) return setProblem("Use only the letters above, each one once.");
    void send(word);
  }

  return (
    <section className="card stack" aria-label="Word builder">
      <p>{missed ? `You made ${found.length} ${found.length === 1 ? "word" : "words"}.` : <>Make <strong>{need} words</strong> to win. You have {found.length}.</>}</p>
      <progress max={need} value={found.length} aria-label="Words made" />
      {found.length > 0 && <ul className="built" aria-label="Your words">{found.map((w) => <li key={w}>{w}</li>)}</ul>}
      {missed ? (
        missed.length > 0 && <><h2>You could also make</h2><ul className="built">{missed.map((w) => <li key={w}>{w}</li>)}</ul></>
      ) : (
        <form className="stack" onSubmit={add}>
          <div className="tiles" role="group" aria-label="Letters">
            {letters.map((l, i) => <button key={i} type="button" disabled={used[i]} onClick={() => { setText(text + l); setProblem(""); }}>{l}</button>)}
          </div>
          <label>
            Your word
            <input ref={input} value={text} onChange={(e) => { setText(e.target.value); setProblem(""); }} maxLength={letters.length} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </label>
          {problem && <p className="error" role="alert">{problem}</p>}
          <p className="muted small" role="status">{note}</p>
          <div className="row">
            <button className="button" disabled={busy || !word}>{busy ? "Checking…" : "Add word"}</button>
            <button type="button" className="button quiet" disabled={!text} onClick={() => setText("")}>Clear</button>
            <button type="button" className="link" disabled={busy} onClick={() => void send(null)}>Stop and show words</button>
          </div>
        </form>
      )}
    </section>
  );
}
