"use client";
import { useRef, useState, type FormEvent } from "react";
import { fits } from "@/lib/games/numbers";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";
import styles from "./Builder.module.css";

interface Reply { say: "yes" | "no" | "again" | "stop"; missed?: string[]; end?: Won }

export function Builder({ game, onEnd }: { game: Extract<Game, { kind: "builder" }>; onEnd: (won: Won) => void }) {
  const { letters, need } = game.puzzle;
  const [found, setFound] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [shaking, setShaking] = useState(false);
  const [missed, setMissed] = useState<string[] | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const word = text.trim().toLowerCase();
  const spare = [...word];
  const used = letters.map((l) => {
    const i = spare.indexOf(l);
    if (i >= 0) spare.splice(i, 1);
    return i >= 0;
  });

  function triggerShake() {
    setShaking(true);
    setTimeout(() => setShaking(false), 450);
  }

  async function send(what: string | null) {
    setBusy(true);
    setProblem("");
    setNote("");
    const { data, error } = await createClient().rpc("build_word", { game: game.id, ...(what && { word: what }) });
    setBusy(false);
    if (error) {
      triggerShake();
      return setProblem("We couldn't check that. Try again.");
    }
    const reply = data as Reply;
    if (reply.say === "yes") {
      setFound((all) => [...all, what!]);
    }
    if (reply.say === "no") {
      triggerShake();
      setProblem(`${what!.toUpperCase()} isn't in our word list.`);
    } else {
      setNote(reply.say === "again" ? "You have that one." : reply.say === "yes" ? `${what!.toUpperCase()} counts!` : "");
    }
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
    if (word.length < 3) {
      triggerShake();
      return setProblem("Use three letters or more.");
    }
    if (!fits(word, letters)) {
      triggerShake();
      return setProblem("Use only the letters above, each one once.");
    }
    void send(word);
  }

  const progressPct = Math.min(100, Math.round((found.length / need) * 100));

  return (
    <section className={styles.section} aria-label="Word builder">
      <p className={styles.goalText}>
        {missed ? (
          `You made ${found.length} ${found.length === 1 ? "word" : "words"}.`
        ) : (
          <>
            Make <strong>{need} words</strong> to win. You have {found.length}.
          </>
        )}
      </p>

      <div className={styles.progressWrap} role="progressbar" aria-valuenow={found.length} aria-valuemin={0} aria-valuemax={need} aria-label="Words made">
        <div className={styles.progressBar} style={{ width: `${progressPct}%` }} />
      </div>

      {found.length > 0 && (
        <ul className={styles.chipList} aria-label="Your words">
          {found.map((w) => (
            <li key={w} className={styles.chip}>
              {w}
            </li>
          ))}
        </ul>
      )}

      {missed ? (
        missed.length > 0 && (
          <div className={styles.section}>
            <p className={styles.goalText}>You could also make:</p>
            <ul className={styles.chipList}>
              {missed.map((w) => (
                <li key={w} className={styles.chip}>
                  {w}
                </li>
              ))}
            </ul>
          </div>
        )
      ) : (
        <form className={`${styles.form} ${shaking ? styles.shaking : ""}`} onSubmit={add}>
          <div className={styles.letterRack} role="group" aria-label="Letters">
            {letters.map((l, i) => (
              <button
                key={i}
                type="button"
                className={styles.letterBtn}
                disabled={used[i]}
                onClick={() => {
                  setText(text + l);
                  setProblem("");
                }}
              >
                {l}
              </button>
            ))}
          </div>

          <input
            ref={input}
            className={styles.inputField}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setProblem("");
            }}
            placeholder="Type or tap letters"
            maxLength={letters.length}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Your word"
          />

          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}

          <p className={styles.noteText} role="status">
            {note}
          </p>

          <div className={styles.buttonRow}>
            <button className={styles.addBtn} disabled={busy || !word}>
              {busy ? "Checking…" : "Add word"}
            </button>
            <button
              type="button"
              className={styles.clearBtn}
              disabled={!text}
              onClick={() => setText("")}
            >
              Clear
            </button>
            <button
              type="button"
              className={styles.stopBtn}
              disabled={busy}
              onClick={() => void send(null)}
            >
              Stop and show words
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
