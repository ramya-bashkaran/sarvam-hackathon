"use client";
import { useEffect, useRef, useState } from "react";
import type { GameProps } from "../api";
import styles from "./memory.module.css";

/** Turn two cards at a time. A term and its meaning are a match. */
export function MemoryMatch({ started, check, onWon }: GameProps<"memory">) {
  const { cards } = started;
  const [open, setOpen] = useState<number[]>([]);
  const [found, setFound] = useState<[number, number][]>([]);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const matched = new Set(found.flat());

  async function turn(index: number) {
    if (busy || matched.has(index) || open.includes(index)) return;
    if (open.length === 0) return setOpen([index]);
    const first = open[0];
    setOpen([first, index]);
    setBusy(true);
    setTries((n) => n + 1);
    try {
      const answer = await check({ game: "memory", a: first, b: index });
      if (answer.game !== "memory") return;
      if (answer.match) {
        const next: [number, number][] = [...found, [first, index]];
        setFound(next);
        setOpen([]);
        setMessage("A match!");
        setBusy(false);
        if (next.length * 2 === cards.length) onWon({ pairs: next });
      } else {
        setMessage("Not a match. Look again.");
        timer.current = setTimeout(() => {
          setOpen([]);
          setBusy(false);
        }, 1000);
      }
    } catch (error) {
      setMessage((error as Error).message);
      setOpen([]);
      setBusy(false);
    }
  }

  return (
    <div>
      <p className={styles.status} role="status">{message || `Match each term with what it means. ${found.length} of ${cards.length / 2} found.`}</p>
      <div className={styles.grid} role="group" aria-label="Cards">
        {cards.map((text, i) => {
          const isFound = matched.has(i);
          const isUp = isFound || open.includes(i);
          return (
            <button
              key={i}
              type="button"
              className={`${styles.card} ${isFound ? styles.found : isUp ? styles.up : styles.down}`}
              disabled={busy && !isUp ? true : isFound}
              aria-label={isUp ? text : `Card ${i + 1}, face down`}
              onClick={() => void turn(i)}
            >
              {isUp ? text : <span aria-hidden="true">?</span>}
            </button>
          );
        })}
      </div>
      <p className={styles.status}>Tries: {tries}</p>
    </div>
  );
}
