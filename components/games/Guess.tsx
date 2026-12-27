"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { letters } from "@/lib/games/puzzles";
import type { Game, Guessed, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";

export function Guess({ game, onEnd }: { game: Extract<Game, { kind: "guess" }>; onEnd: (won: Won) => void }) {
  const { items } = game.puzzle;
  const [at, setAt] = useState(0);
  const [states, setStates] = useState<Guessed[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");
  const clue = useRef<HTMLHeadingElement>(null);
  useEffect(() => clue.current?.focus(), [at]);

  const item = items[at];
  const state = states[at];
  const typed = letters(text.trim().toLowerCase());
  // A tile is used up once for each time its letter was typed.
  const spare = [...typed];
  const used = item.tiles.map((tile) => {
    const i = spare.indexOf(tile);
    if (i >= 0) spare.splice(i, 1);
    return i >= 0;
  });

  async function guess(event: FormEvent) {
    event.preventDefault();
    if (!typed.length || busy || state?.done) return;
    setBusy(true);
    setTrouble("");
    const { data, error } = await createClient().rpc("guess_word", { game: game.id, item: at, guess: text });
    const next = data as Guessed | null;
    if (error || !next) setTrouble("We couldn't check that word. Try again.");
    else {
      setStates((all) => Object.assign([...all], { [at]: next }));
      if (!next.hit) setText("");
      if (next.end) onEnd(next.end);
    }
    setBusy(false);
  }

  const over = states.length === items.length && states.every((s) => s?.done);
  if (over) {
    return (
      <ol className="quiz-review">
        {items.map((it, i) => <li key={i} data-correct={states[i].hit}><strong>{states[i].word}</strong><p>{it.clue}</p></li>)}
      </ol>
    );
  }
  return (
    <form className="card stack guess" onSubmit={(e) => void guess(e)}>
      <p className="muted small">Word {at + 1} of {items.length}. Get three to win.</p>
      <progress max={items.length} value={states.filter((s) => s?.done).length} aria-label="Words finished" />
      <h2 ref={clue} tabIndex={-1} lang={game.language ?? undefined}>{item.clue}</h2>
      {state?.done ? (
        <>
          <p className="notice" role="status"><strong>{state.hit ? "Yes!" : "The word was"}</strong> {state.word}</p>
          <button key="next" type="button" className="button" onClick={() => { setAt(at + 1); setText(""); }}>Next word</button>
        </>
      ) : (
        <>
          <label>
            Your word, {item.size} letters
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={60} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </label>
          <div className="tiles" role="group" aria-label="Letters">
            {item.tiles.map((tile, i) => <button key={i} type="button" disabled={used[i]} onClick={() => setText((t) => t + tile)}>{tile}</button>)}
          </div>
          <p className={state ? "error" : "muted small"} role="status">
            {state ? `Not that one. ${3 - state.misses} ${state.misses === 2 ? "try" : "tries"} left.` : "Tap the letters or type. Two of them aren't in the word."}
          </p>
          {trouble && <p className="error" role="alert">{trouble}</p>}
          <div className="row">
            <button className="button" disabled={!typed.length || busy}>{busy ? "Checking…" : "Check"}</button>
            <button type="button" className="button quiet" disabled={!typed.length} onClick={() => setText(typed.slice(0, -1).join(""))}>Delete a letter</button>
          </div>
        </>
      )}
    </form>
  );
}
