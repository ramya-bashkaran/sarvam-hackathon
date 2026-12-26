"use client";
import { useState, type FormEvent } from "react";
import { equationProblem } from "@/lib/games/numbers";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";

interface Reply { marks: string; answer?: string; end?: Won }
const KEYS = [..."1234567890+-×="];
const MEANING: Record<string, string> = { r: "right place", m: "belongs somewhere else", n: "not in it" };
/** Keyboards have no × key, so * and x count too. */
const tidy = (text: string, size: number) => text.replace(/[*xX]/g, "×").replace(/[−–]/g, "-").replace(/[^0-9+×=-]/g, "").slice(0, size);

export function Equation({ game, onEnd }: { game: Extract<Game, { kind: "equation" }>; onEnd: (won: Won) => void }) {
  const { size, tries } = game.puzzle;
  const [tried, setTried] = useState<(Reply & { guess: string })[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const last = tried.at(-1);
  // Signs and numbers already shown not to be in it at all.
  const out = new Set(tried.flatMap((t) => [...t.guess].filter((c, i) => t.marks[i] === "n" && ![...t.guess].some((d, j) => d === c && t.marks[j] !== "n"))));

  async function guess(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const wrong = equationProblem(text, size) || (tried.some((t) => t.guess === text) ? "You've tried that one." : "");
    setProblem(wrong);
    if (wrong) return;
    setBusy(true);
    const { data, error } = await createClient().rpc("guess_equation", { game: game.id, guess: text });
    setBusy(false);
    if (error) return setProblem("We couldn't check that. Try again.");
    const reply = data as Reply;
    setTried([...tried, { ...reply, guess: text }]);
    setText("");
    if (reply.end) onEnd(reply.end);
  }

  return (
    <section className="card stack equation" aria-label="Guess the equation">
      <p className="muted small">Solid green: right place. Dashed: belongs somewhere else. Crossed out: not in it.</p>
      <ol className="tried" aria-label="Your tries">
        {tried.map((t, n) => (
          <li key={n} aria-label={[...t.guess].map((c, i) => `${c} ${MEANING[t.marks[i]]}`).join(", ")}>
            {[...t.guess].map((c, i) => <span key={i} data-mark={t.marks[i]} aria-hidden="true">{c}</span>)}
          </li>
        ))}
        {!last?.end && <li aria-hidden="true">{Array.from({ length: size }, (_, i) => <span key={i}>{text[i] ?? ""}</span>)}</li>}
      </ol>
      {last?.end ? (last.answer && <p role="status">It was <strong>{last.answer}</strong>.</p>) : (
        <form className="stack" onSubmit={(e) => void guess(e)}>
          <label>
            Your equation, {size} places
            <input value={text} onChange={(e) => { setText(tidy(e.target.value, size)); setProblem(""); }} autoComplete="off" autoCorrect="off" spellCheck={false} />
          </label>
          <div className="tiles" role="group" aria-label="Numbers and signs">
            {KEYS.map((k) => <button key={k} type="button" data-mark={out.has(k) ? "n" : undefined} aria-label={out.has(k) ? `${k}, not in it` : k} onClick={() => { setText((t) => tidy(t + k, size)); setProblem(""); }}>{k}</button>)}
          </div>
          {problem && <p className="error" role="alert">{problem}</p>}
          <p className="muted small" role="status">{tries - tried.length === 1 ? "Last try." : `${tries - tried.length} tries left.`}</p>
          <div className="row">
            <button className="button" disabled={busy || !text}>{busy ? "Checking…" : "Check"}</button>
            <button type="button" className="button quiet" disabled={!text} onClick={() => setText(text.slice(0, -1))}>Delete</button>
          </div>
        </form>
      )}
    </section>
  );
}
