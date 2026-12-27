"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { letters } from "@/lib/games/puzzles";
import type { Game, Guessed, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";
import styles from "./Guess.module.css";

export function Guess({ game, onEnd }: { game: Extract<Game, { kind: "guess" }>; onEnd: (won: Won) => void }) {
  const { items } = game.puzzle;
  const [at, setAt] = useState(0);
  const [states, setStates] = useState<Guessed[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [shaking, setShaking] = useState(false);
  const clue = useRef<HTMLHeadingElement>(null);
  useEffect(() => clue.current?.focus(), [at]);

  const item = items[at];
  const state = states[at];
  const typed = letters(text.trim().toLowerCase());
  // A tile is used up once for each time its letter was typed.
  const spare = [...typed];
  const used = item?.tiles.map((tile) => {
    const i = spare.indexOf(tile);
    if (i >= 0) spare.splice(i, 1);
    return i >= 0;
  });

  function triggerShake() {
    setShaking(true);
    setTimeout(() => setShaking(false), 450);
  }

  async function guess(event: FormEvent) {
    event.preventDefault();
    if (!typed.length || busy || state?.done) return;
    setBusy(true);
    setTrouble("");
    const { data, error } = await createClient().rpc("guess_word", { game: game.id, item: at, guess: text });
    const next = data as Guessed | null;
    if (error || !next) {
      triggerShake();
      setTrouble("We couldn't check that word. Try again.");
    } else {
      setStates((all) => Object.assign([...all], { [at]: next }));
      if (!next.hit) {
        triggerShake();
        setText("");
      }
      if (next.end) onEnd(next.end);
    }
    setBusy(false);
  }

  const over = states.length === items.length && states.every((s) => s?.done);
  if (over) {
    return (
      <ol className={styles.reviewList}>
        {items.map((it, i) => (
          <li key={i} className={styles.reviewItem} data-correct={states[i].hit}>
            <strong className={styles.reviewWord}>{states[i].word}</strong>
            <p className={styles.reviewClue}>{it.clue}</p>
          </li>
        ))}
      </ol>
    );
  }

  const finishedCount = states.filter((s) => s?.done).length;
  const progressPct = Math.min(100, Math.round((finishedCount / items.length) * 100));

  return (
    <div className={styles.section}>
      <p className={styles.intro}>
        Word {at + 1} of {items.length} · Get three right to win
      </p>

      <div className={styles.progressWrap} role="progressbar" aria-valuenow={finishedCount} aria-valuemin={0} aria-valuemax={items.length} aria-label="Words finished">
        <div className={styles.progressBar} style={{ width: `${progressPct}%` }} />
      </div>

      <h2 ref={clue} tabIndex={-1} className={styles.clueTitle} lang={game.language ?? undefined}>
        {item.clue}
      </h2>

      {state?.done ? (
        <div className={styles.form}>
          <p className={styles.noticeBox} role="status">
            <strong>{state.hit ? "Yes!" : "The word was"}</strong> {state.word}
          </p>
          <button
            key="next"
            type="button"
            className={styles.checkBtn}
            onClick={() => {
              setAt(at + 1);
              setText("");
            }}
          >
            Next word →
          </button>
        </div>
      ) : (
        <form className={`${styles.form} ${shaking ? styles.shaking : ""}`} onSubmit={(e) => void guess(e)}>
          <input
            className={styles.inputField}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`${item.size} letters`}
            maxLength={60}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-label={`Your word, ${item.size} letters`}
          />

          <div className={styles.letterRack} role="group" aria-label="Letters">
            {item.tiles.map((tile, i) => (
              <button
                key={i}
                type="button"
                className={styles.tileBtn}
                disabled={used?.[i]}
                onClick={() => setText((t) => t + tile)}
              >
                {tile}
              </button>
            ))}
          </div>

          <p className={state && !state.hit ? styles.errorText : styles.statusText} role="status">
            {state
              ? `Not that one. ${3 - state.misses} ${state.misses === 2 ? "try" : "tries"} left.`
              : "Tap letters or type. Two letters are extra decoys."}
          </p>

          {trouble && (
            <p className="error" role="alert">
              {trouble}
            </p>
          )}

          <div className={styles.buttonRow}>
            <button className={styles.checkBtn} disabled={!typed.length || busy}>
              {busy ? "Checking…" : "Check Word"}
            </button>
            <button
              type="button"
              className={styles.delBtn}
              disabled={!typed.length}
              onClick={() => setText(typed.slice(0, -1).join(""))}
            >
              ⌫ Delete
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
