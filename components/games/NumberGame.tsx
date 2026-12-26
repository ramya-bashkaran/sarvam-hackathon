"use client";
import { useRef, useState, type FormEvent } from "react";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";

interface Reply { say: "higher" | "lower" | "yes"; clue?: string; answer?: number; end?: Won }

export function NumberGame({ game, onEnd }: { game: Extract<Game, { kind: "number" }>; onEnd: (won: Won) => void }) {
  const { max, tries } = game.puzzle;
  const [tried, setTried] = useState<(Reply & { guess: number })[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const low = Math.max(1, ...tried.filter((t) => t.say === "higher").map((t) => t.guess + 1));
  const high = Math.min(max, ...tried.filter((t) => t.say === "lower").map((t) => t.guess - 1));
  const last = tried.at(-1);
  const left = tries - tried.length;

  async function guess(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const n = Number(text);
    input.current?.focus();
    // A guess outside the range can only waste a try.
    if (!/^\d+$/.test(text.trim()) || n < low || n > high) return setProblem(`Pick a whole number from ${low} to ${high}.`);
    setBusy(true);
    setProblem("");
    const { data, error } = await createClient().rpc("guess_number", { game: game.id, guess: n });
    setBusy(false);
    if (error) return setProblem("We couldn't check that number. Try again.");
    const reply = data as Reply;
    setTried([...tried, { ...reply, guess: n }]);
    setText("");
    if (reply.end) onEnd(reply.end);
  }

  return (
    <section className="card stack" aria-label="Guess the number">
      <p>{last?.end ? (last.say === "yes" ? `${last.guess} is the number.` : `The number was ${last.answer}.`) : <>It&apos;s somewhere from <strong>{low}</strong> to <strong>{high}</strong>.</>}</p>
      {tried.length > 0 && (
        <ol className="tried" aria-label="Your tries">
          {tried.map((t) => <li key={t.guess}><strong>{t.guess}</strong> {t.say === "yes" ? "Yes!" : t.say === "higher" ? "Go higher ↑" : "Go lower ↓"}</li>)}
        </ol>
      )}
      {tried.filter((t) => t.clue).map((t) => <p key={t.guess} className="notice"><strong>Clue:</strong> {t.clue}</p>)}
      {!last?.end && (
        <form className="stack" onSubmit={(e) => void guess(e)}>
          <label>
            Your number
            <input ref={input} inputMode="numeric" autoComplete="off" maxLength={4} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          {problem && <p className="error" role="alert">{problem}</p>}
          <p className="muted small" role="status">{last && `${last.guess}: go ${last.say}. `}{left === 1 ? "Last try." : `${left} tries left.`}</p>
          <button className="button" disabled={busy || !text.trim()}>{busy ? "Checking…" : "Guess"}</button>
        </form>
      )}
    </section>
  );
}
