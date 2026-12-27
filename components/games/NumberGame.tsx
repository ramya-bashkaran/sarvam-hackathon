"use client";
import { useRef, useState, type FormEvent } from "react";
import { Glyph } from "@/components/Glyph";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";
import styles from "./NumberGame.module.css";

interface Reply { say: "higher" | "lower" | "yes"; clue?: string; answer?: number; end?: Won }

const PAD_KEYS = [1, 2, 3, 4, 5, 6, 7, 8, 9, "⌫", 0, "↵"];

export function NumberGame({ game, onEnd }: { game: Extract<Game, { kind: "number" }>; onEnd: (won: Won) => void }) {
  const { max, tries } = game.puzzle;
  const [tried, setTried] = useState<(Reply & { guess: number })[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [shaking, setShaking] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const low = Math.max(1, ...tried.filter((t) => t.say === "higher").map((t) => t.guess + 1));
  const high = Math.min(max, ...tried.filter((t) => t.say === "lower").map((t) => t.guess - 1));
  const last = tried.at(-1);
  const left = tries - tried.length;

  function triggerShake() {
    setShaking(true);
    setTimeout(() => setShaking(false), 450);
  }

  async function guessNumber(val: number) {
    if (busy) return;
    input.current?.focus();
    if (val < low || val > high) {
      triggerShake();
      return setProblem(`Pick a whole number from ${low} to ${high}.`);
    }
    setBusy(true);
    setProblem("");
    const { data, error } = await createClient().rpc("guess_number", { game: game.id, guess: val });
    setBusy(false);
    if (error) {
      triggerShake();
      return setProblem("We couldn't check that number. Try again.");
    }
    const reply = data as Reply;
    setTried([...tried, { ...reply, guess: val }]);
    setText("");
    if (reply.end) onEnd(reply.end);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const n = Number(text);
    if (!/^\d+$/.test(text.trim())) {
      triggerShake();
      return setProblem(`Pick a whole number from ${low} to ${high}.`);
    }
    void guessNumber(n);
  }

  function handlePad(key: number | string) {
    if (key === "⌫") {
      setText((t) => t.slice(0, -1));
      setProblem("");
    } else if (key === "↵") {
      const n = Number(text);
      if (/^\d+$/.test(text.trim())) void guessNumber(n);
    } else {
      if (text.length < 4) {
        setText((t) => t + key);
        setProblem("");
      }
    }
  }

  return (
    <section className={styles.section} aria-label="Guess the number">
      <p className={styles.intro}>
        {last?.end ? (
          last.say === "yes" ? (
            `${last.guess} is the secret number!`
          ) : (
            `The number was ${last.answer}.`
          )
        ) : (
          <>
            It&apos;s somewhere from <strong>{low}</strong> to <strong>{high}</strong>.
          </>
        )}
      </p>

      <div className={styles.magicOrb} aria-hidden="true">
        <div className={styles.orbIcon}><Glyph name="orb" size={34} /></div>
      </div>

      {tried.length > 0 && (
        <ol className={styles.triedList} aria-label="Your tries">
          {tried.map((t) => (
            <li key={t.guess} className={styles.triedItem}>
              <span>{t.guess}</span>
              {t.say === "yes" && <span className={styles.badgeYes}>Yes! Correct</span>}
              {t.say === "higher" && <span className={styles.badgeHigher}>Go higher ↑</span>}
              {t.say === "lower" && <span className={styles.badgeLower}>Go lower ↓</span>}
            </li>
          ))}
        </ol>
      )}

      {tried
        .filter((t) => t.clue)
        .map((t) => (
          <p key={t.guess} className={styles.clueBox}>
            <strong>Clue:</strong> {t.clue}
          </p>
        ))}

      {!last?.end && (
        <form className={`${styles.form} ${shaking ? styles.shaking : ""}`} onSubmit={submit}>
          <input
            ref={input}
            className={styles.inputField}
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setProblem("");
            }}
            placeholder="Enter guess"
            aria-label="Your number"
          />

          <div className={styles.keypad} role="group" aria-label="Number keypad">
            {PAD_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                className={styles.keyBtn}
                onClick={() => handlePad(k)}
                aria-label={k === "⌫" ? "Backspace" : k === "↵" ? "Submit guess" : String(k)}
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
            {last && `${last.guess}: go ${last.say}. `}
            {left === 1 ? "Last try!" : `${left} tries remaining.`}
          </p>

          <button className={styles.submitBtn} disabled={busy || !text.trim()}>
            {busy ? "Checking…" : "Guess Number"}
          </button>
        </form>
      )}
    </section>
  );
}
