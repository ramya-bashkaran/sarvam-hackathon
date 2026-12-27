"use client";
import { useState, type CSSProperties, type FormEvent } from "react";
import { equationProblem } from "@/lib/games/numbers";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";
import styles from "./Equation.module.css";

interface Reply { marks: string; answer?: string; end?: Won }
const KEYS = [..."1234567890+-×="];
const MEANING: Record<string, string> = { r: "right place", m: "belongs somewhere else", n: "not in it" };
/** Keyboards have no × key, so * and x count too. */
const tidy = (text: string, size: number) =>
  text
    .replace(/[*xX]/g, "×")
    .replace(/[−–]/g, "-")
    .replace(/[^0-9+×=-]/g, "")
    .slice(0, size);

export function Equation({ game, onEnd }: { game: Extract<Game, { kind: "equation" }>; onEnd: (won: Won) => void }) {
  const { size, tries } = game.puzzle;
  const [tried, setTried] = useState<(Reply & { guess: string })[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [shaking, setShaking] = useState(false);
  const last = tried.at(-1);
  // Signs and numbers already shown not to be in it at all.
  const out = new Set(
    tried.flatMap((t) =>
      [...t.guess].filter((c, i) => t.marks[i] === "n" && ![...t.guess].some((d, j) => d === c && t.marks[j] !== "n")),
    ),
  );

  function triggerShake() {
    setShaking(true);
    setTimeout(() => setShaking(false), 450);
  }

  async function guess(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const wrong = equationProblem(text, size) || (tried.some((t) => t.guess === text) ? "You've tried that one." : "");
    setProblem(wrong);
    if (wrong) {
      triggerShake();
      return;
    }
    setBusy(true);
    const { data, error } = await createClient().rpc("guess_equation", { game: game.id, guess: text });
    setBusy(false);
    if (error) {
      triggerShake();
      return setProblem("We couldn't check that. Try again.");
    }
    const reply = data as Reply;
    setTried([...tried, { ...reply, guess: text }]);
    setText("");
    if (reply.end) onEnd(reply.end);
  }

  return (
    <section className={styles.section} aria-label="Guess the equation">
      <p className={styles.legend}>
        <span className={styles.swatch} data-mark="r" /> Green: right place · <span className={styles.swatch} data-mark="m" /> Yellow (dashed): wrong place · <span className={styles.swatch} data-mark="n" /> Grey (strikethrough): not in equation
      </p>

      <ol className={styles.gridList} aria-label="Your tries">
        {tried.map((t, n) => (
          <li
            key={n}
            className={styles.row}
            data-won={/^r+$/.test(t.marks) ? "" : undefined}
            aria-label={[...t.guess].map((c, i) => `${c} ${MEANING[t.marks[i]]}`).join(", ")}
          >
            {[...t.guess].map((c, i) => (
              <span
                key={i}
                className={styles.cell}
                data-mark={t.marks[i]}
                style={{ "--i": i } as CSSProperties}
                aria-hidden="true"
              >
                {c}
              </span>
            ))}
          </li>
        ))}
        {!last?.end && (
          <li className={styles.row} aria-hidden="true">
            {Array.from({ length: size }, (_, i) => (
              <span key={`${i}-${text[i] ?? ""}`} className={`${styles.cell} ${styles.activeCell}`} data-filled={text[i] ? "" : undefined}>
                {text[i] ?? ""}
              </span>
            ))}
          </li>
        )}
      </ol>

      {last?.end ? (
        last.answer && (
          <p className={styles.legend} role="status">
            The equation was <strong>{last.answer}</strong>.
          </p>
        )
      ) : (
        <form className={`${styles.form} ${shaking ? styles.shaking : ""}`} onSubmit={(e) => void guess(e)}>
          <input
            className={styles.inputField}
            value={text}
            onChange={(e) => {
              setText(tidy(e.target.value, size));
              setProblem("");
            }}
            placeholder={`${size} symbols`}
            maxLength={size}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={`Your equation, ${size} places`}
          />

          <div className={styles.tilesRow} role="group" aria-label="Numbers and signs">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                className={styles.tileBtn}
                data-mark={out.has(k) ? "n" : undefined}
                aria-label={out.has(k) ? `${k}, not in it` : k}
                onClick={() => {
                  setText((t) => tidy(t + k, size));
                  setProblem("");
                }}
              >
                {k}
              </button>
            ))}
          </div>

          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}

          <p className={styles.statusText} role="status">
            {tries - tried.length === 1 ? "Last try!" : `${tries - tried.length} tries remaining.`}
          </p>

          <div className={styles.buttonRow}>
            <button className={styles.checkBtn} disabled={busy || !text}>
              {busy ? "Checking…" : "Check Equation"}
            </button>
            <button
              type="button"
              className={styles.delBtn}
              disabled={!text}
              onClick={() => setText(text.slice(0, -1))}
            >
              ⌫ Delete
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
