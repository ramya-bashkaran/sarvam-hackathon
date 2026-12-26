"use client";
import { useState } from "react";
import type { GameProps } from "../api";
import styles from "./ladder.module.css";

/** Change one letter at a time, and land on a real word each time, to get from the first word to the last. */
export function WordLadder({ started, check, onWon }: GameProps<"ladder">) {
  const { start, end, steps } = started;
  const [path, setPath] = useState([start]);
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const last = path[path.length - 1];

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const word = next.trim().toLowerCase();
    if (busy) return;
    if (!/^[a-z]{4}$/.test(word)) return setMessage("Use a word of four letters.");
    if (path.includes(word)) return setMessage("You've used that word already.");
    setBusy(true);
    setMessage("");
    try {
      const answer = await check({ game: "ladder", from: last, word });
      if (answer.game !== "ladder") return;
      if (!answer.valid) return setMessage(answer.reason);
      const all = [...path, word];
      setPath(all);
      setNext("");
      if (word === end) onWon({ path: all });
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className={styles.status}>Change one letter at a time. You can do it in {steps} steps.</p>
      <div className={styles.goal} aria-label={`From ${start} to ${end}`}>
        <span className={styles.word}>{start}</span>
        <span aria-hidden="true">→</span>
        <span className={`${styles.word} ${styles.target}`}>{end}</span>
      </div>
      <ol className={styles.rungs} aria-label="Your ladder">
        {path.map((word, i) => (
          <li key={word} className={`${styles.rung} ${i === path.length - 1 ? styles.current : ""}`}>{word}</li>
        ))}
      </ol>
      <form className={styles.form} onSubmit={(e) => void add(e)}>
        <label className="sr-only" htmlFor="ladder-word">Next word</label>
        <input
          id="ladder-word" className={styles.field} value={next} onChange={(e) => setNext(e.target.value)}
          maxLength={4} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus placeholder={`Change a letter of ${last}`}
        />
        <div className={styles.row}>
          <button className="button" disabled={busy || next.trim().length !== 4}>Add word</button>
          <button type="button" className="button quiet" disabled={busy || path.length === 1} onClick={() => { setPath(path.slice(0, -1)); setMessage(""); }}>Go back one</button>
        </div>
      </form>
      <p className={styles.status} role="status">{message}</p>
    </div>
  );
}
