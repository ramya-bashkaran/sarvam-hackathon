"use client";
import { useRef, useState, type FormEvent } from "react";
import { shortest, stepProblem } from "@/lib/games/ladder";
import ladderWords from "@/lib/games/ladder-words.json";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";

const WORDS = new Set(ladderWords.all.split(" "));
const PLACES = ["first", "second", "third", "last"];

export function Ladder({ game, onEnd }: { game: Extract<Game, { kind: "ladder" }>; onEnd: (won: Won) => void }) {
  const { start, target, best } = game.puzzle;
  const [steps, setSteps] = useState([start]);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const now = steps.at(-1)!;

  async function finish(all: string[]) {
    setSaving(true);
    setProblem("");
    const { data, error } = await createClient().rpc("finish_ladder", { game: game.id, steps: all });
    setSaving(false);
    if (error) return setProblem("We couldn't save your win. Press the button to try again.");
    setOver(true);
    onEnd(data as Won);
  }

  function add(event: FormEvent) {
    event.preventDefault();
    if (now === target) return void finish(steps);
    const word = text.trim().toLowerCase();
    const wrong = stepProblem(now, word, WORDS) || (steps.length > 30 ? "That's a tall ladder. Undo a few steps and try another way." : "");
    setProblem(wrong);
    setNote("");
    input.current?.focus();
    if (wrong) return;
    const all = [...steps, word];
    setSteps(all);
    setText("");
    if (word === target) void finish(all);
  }

  function hint() {
    const path = shortest(now, target, WORDS);
    const next = path?.[1];
    setProblem("");
    setNote(next ? `Try changing the ${PLACES[[...now].findIndex((c, i) => c !== next[i])]} letter of ${now.toUpperCase()}.` : "There's no way on from here. Undo a step.");
  }

  return (
    <section className="card stack ladder" aria-label="Word ladder">
      <p>Turn <strong>{start.toUpperCase()}</strong> into <strong>{target.toUpperCase()}</strong>. It can be done in {best} steps.</p>
      <ol aria-label="Your ladder">
        {steps.map((word, n) => (
          <li key={n} aria-label={word}>
            {[...word].map((c, i) => <span key={i} data-new={(n > 0 && c !== steps[n - 1][i]) || undefined} data-fits={c === target[i] || undefined} aria-hidden="true">{c}</span>)}
          </li>
        ))}
        {now !== target && <li className="ladder-goal" aria-hidden="true">{[...target].map((c, i) => <span key={i}>{c}</span>)}</li>}
      </ol>
      {over ? <p role="status">Done in {steps.length - 1} {steps.length === 2 ? "step" : "steps"}.</p> : (
        <form className="stack" onSubmit={add}>
          {now !== target && (
            <label>
              Next word
              <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={4} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            </label>
          )}
          {problem && <p className="error" role="alert">{problem}</p>}
          <p className="muted small" role="status">{note}</p>
          <div className="row">
            <button className="button" disabled={saving || (now !== target && text.trim().length === 0)}>{now === target ? "Finish" : "Add word"}</button>
            <button type="button" className="button quiet" disabled={saving || steps.length === 1} onClick={() => { setSteps(steps.slice(0, -1)); setProblem(""); setNote(""); }}>Undo</button>
            {now !== target && <button type="button" className="link" onClick={hint}>Give me a hint</button>}
          </div>
        </form>
      )}
    </section>
  );
}
