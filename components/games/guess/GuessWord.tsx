"use client";
import { useState } from "react";
import type { GameProps } from "../api";
import styles from "./guess.module.css";

/** One clue at a time. Each wrong guess shows the next, easier clue. */
export function GuessWord({ started, check, onWon, onLost }: GameProps<"guess">) {
  const [clues, setClues] = useState([started.clue]);
  const [guess, setGuess] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const word = guess.trim().toLowerCase();
    if (!/^[a-z]+$/.test(word) || busy) return setMessage("Type the word in letters a to z.");
    setBusy(true);
    setMessage("");
    try {
      const answer = await check({ game: "guess", guess: word, clue: clues.length - 1 });
      if (answer.game !== "guess") return;
      if (answer.correct) return onWon({ guess: word });
      if (answer.clue) {
        setClues((all) => [...all, answer.clue!]);
        setMessage("Not that one. Here is an easier clue.");
      } else {
        onLost();
      }
      setGuess("");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className={styles.status}>Clue {clues.length} of {started.clues}. The word has {started.length} letters.</p>
      <ol className={styles.clues} aria-label="Clues so far">
        {clues.map((clue, i) => (
          <li key={i} className={`${styles.clue} ${i === clues.length - 1 ? styles.latest : ""}`}>{clue}</li>
        ))}
      </ol>
      <div className={styles.blanks} aria-hidden="true">
        {Array.from({ length: started.length }, (_, i) => <span key={i} className={styles.blank} />)}
      </div>
      <form className={styles.form} onSubmit={(e) => void submit(e)}>
        <label className="sr-only" htmlFor="guess-word">Your guess</label>
        <input
          id="guess-word" className={styles.field} value={guess} onChange={(e) => setGuess(e.target.value)}
          maxLength={12} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus placeholder="Type your guess"
        />
        <button className="button" disabled={busy || guess.trim() === ""}>Guess</button>
      </form>
      <p className={styles.status} role="status">{message}</p>
    </div>
  );
}
