"use client";
import { useRef, useState, type FormEvent } from "react";
import { shortest, stepProblem } from "@/lib/games/ladder";
import ladderWords from "@/lib/games/ladder-words.json";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";
import styles from "./Ladder.module.css";

const WORDS = new Set(ladderWords.all.split(" "));
const PLACES = ["first", "second", "third", "last"];

export function Ladder({ game, onEnd }: { game: Extract<Game, { kind: "ladder" }>; onEnd: (won: Won) => void }) {
  const { start, target, best } = game.puzzle;
  const [steps, setSteps] = useState([start]);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const now = steps.at(-1)!;

  function triggerShake() {
    setShaking(true);
    setTimeout(() => setShaking(false), 450);
  }

  async function finish(all: string[]) {
    setSaving(true);
    setProblem("");
    const { data, error } = await createClient().rpc("finish_ladder", { game: game.id, steps: all });
    setSaving(false);
    if (error) {
      triggerShake();
      return setProblem("We couldn't save your win. Press the button to try again.");
    }
    setOver(true);
    onEnd(data as Won);
  }

  function add(event: FormEvent) {
    event.preventDefault();
    if (now === target) return void finish(steps);
    const word = text.trim().toLowerCase();
    const wrong =
      stepProblem(now, word, WORDS) ||
      (steps.length > 30 ? "That's a tall ladder. Undo a few steps and try another way." : "");
    setProblem(wrong);
    setNote("");
    input.current?.focus();
    if (wrong) {
      triggerShake();
      return;
    }
    const all = [...steps, word];
    setSteps(all);
    setText("");
    if (word === target) void finish(all);
  }

  function hint() {
    const path = shortest(now, target, WORDS);
    const next = path?.[1];
    setProblem("");
    setNote(
      next
        ? `Try changing the ${PLACES[[...now].findIndex((c, i) => c !== next[i])]} letter of ${now.toUpperCase()}.`
        : "There's no way on from here. Undo a step.",
    );
  }

  return (
    <section className={styles.section} aria-label="Word ladder">
      <p className={styles.intro}>
        Turn <strong>{start.toUpperCase()}</strong> into <strong>{target.toUpperCase()}</strong>. It can be done in{" "}
        {best} steps.
      </p>

      <ol className={styles.ladderList} aria-label="Your ladder">
        {steps.map((word, n) => {
          const isCurrent = n === steps.length - 1 && now !== target;
          return (
            <li key={n} className={`${styles.row} ${isCurrent ? styles.currentRow : ""}`} aria-label={word}>
              {[...word].map((c, i) => (
                <span
                  key={i}
                  className={styles.tile}
                  data-new={(n > 0 && c !== steps[n - 1][i]) || undefined}
                  data-fits={c === target[i] || undefined}
                  aria-hidden="true"
                >
                  {c}
                </span>
              ))}
            </li>
          );
        })}
        {now !== target && (
          <li className={`${styles.row} ${styles.goalRow}`} aria-hidden="true">
            {[...target].map((c, i) => (
              <span key={i} className={styles.goalTile}>
                {c}
              </span>
            ))}
          </li>
        )}
      </ol>

      {over ? (
        <p className={styles.intro} role="status">
          Done in {steps.length - 1} {steps.length === 2 ? "step" : "steps"}!
        </p>
      ) : (
        <form className={`${styles.form} ${shaking ? styles.shaking : ""}`} onSubmit={add}>
          {now !== target && (
            <input
              ref={input}
              className={styles.inputField}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Next 4 letters"
              maxLength={4}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Next word"
            />
          )}

          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}

          <p className={styles.noteText} role="status">
            {note}
          </p>

          <div className={styles.buttonRow}>
            <button
              className={styles.addBtn}
              disabled={saving || (now !== target && text.trim().length === 0)}
            >
              {now === target ? "Finish" : "Add word"}
            </button>
            <button
              type="button"
              className={styles.undoBtn}
              disabled={saving || steps.length === 1}
              onClick={() => {
                setSteps(steps.slice(0, -1));
                setProblem("");
                setNote("");
              }}
            >
              Undo
            </button>
            {now !== target && (
              <button type="button" className={styles.hintBtn} onClick={hint}>
                Give me a hint
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
