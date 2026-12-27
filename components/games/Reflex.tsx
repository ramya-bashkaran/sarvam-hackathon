"use client";
import { useEffect, useRef, useState } from "react";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";
import styles from "./Reflex.module.css";

type Seen = "bee" | "bug" | "caught" | null;

export function Reflex({ game, onEnd }: { game: Extract<Game, { kind: "reflex" }>; onEnd: (won: Won) => void }) {
  const { rounds, win, step } = game.puzzle;
  const [round, setRound] = useState(-1);
  const [score, setScore] = useState(0);
  const [tapped, setTapped] = useState(false);
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const taps = useRef<number[]>([]);
  const next = useRef(-1);

  // The finished log goes to the database, which works out the result.
  async function save(log: number[]) {
    setSaving(true);
    setProblem("");
    const { data, error } = await createClient().rpc("finish_reflex", { game: game.id, taps: log });
    setSaving(false);
    if (error) return setProblem("We couldn't save your game. Press the button to try again.");
    onEnd(data as Won);
  }
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  useEffect(() => {
    if (done) return;
    // Readers who prefer less motion get more time for each round.
    const slow = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1.6 : 1;
    const timer = setInterval(() => {
      next.current++;
      if (next.current >= rounds.length) {
        clearInterval(timer);
        setDone(true);
        void saveRef.current(taps.current);
        return;
      }
      setRound(next.current);
      setTapped(false);
    }, step * slow);
    return () => clearInterval(timer);
  }, [done, rounds.length, step]);

  function tap(cell: number) {
    const now = rounds[round];
    if (done || !now || tapped || now.cell !== cell) return;
    taps.current.push(round);
    setTapped(true);
    if (now.bee) setScore(score + 1);
    if (!now.bee || score + 1 >= win) {
      setDone(true);
      void save(taps.current);
    }
  }

  const now = rounds[round];
  const show = (cell: number): Seen => (now?.cell !== cell ? null : tapped && now.bee ? "caught" : now.bee ? "bee" : "bug");

  return (
    <section className={styles.section} aria-label="Bee reflex">
      <div className={styles.hud} role="status">
        <span>
          Bees <strong>{score}</strong>/{win}
        </span>
        <span>
          Round <strong>{Math.max(round + 1, 0)}</strong>/{rounds.length}
        </span>
      </div>
      <div className={styles.progress} aria-hidden="true">
        <div className={styles.bar} style={{ width: `${(score / win) * 100}%` }} />
      </div>

      <div className={styles.grid} role="group" aria-label="Flowers">
        {Array.from({ length: 9 }, (_, cell) => {
          const seen = show(cell);
          return (
            <button
              key={cell}
              type="button"
              className={styles.cell}
              data-seen={seen ?? undefined}
              disabled={done}
              aria-label={`Flower ${cell + 1}${seen === "bee" ? ", a bee! Tap it" : seen === "bug" ? ", a bug. Don't tap" : seen === "caught" ? ", bee caught" : ""}`}
              onClick={() => tap(cell)}
            >
              <span key={seen ?? "none"} className={styles.face} aria-hidden="true">
                {seen === "bug" ? (
                  <svg viewBox="0 0 32 32" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <ellipse cx="16" cy="19" rx="7" ry="8" fill="currentColor" fillOpacity="0.35" />
                    <circle cx="16" cy="9" r="3.5" fill="currentColor" />
                    <path d="M9 14l-4-3M23 14l4-3M9 20H4M23 20h5M10 26l-3 3M22 26l3 3M13 6l-2-3M19 6l2-3" />
                  </svg>
                ) : seen ? (
                  <svg viewBox="0 0 32 32" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <ellipse cx="16" cy="18" rx="8" ry="6.5" fill="currentColor" fillOpacity="0.35" />
                    <path d="M13 13v10M19 13v10" />
                    <path d="M12 12c-4-6-9-4-7 0s6 3 7 0ZM20 12c4-6 9-4 7 0s-6 3-7 0Z" fill="currentColor" fillOpacity="0.2" />
                    <circle cx="23" cy="17" r="1.2" fill="currentColor" stroke="none" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 32 32" width="100%" height="100%" fill="currentColor">
                    <circle cx="16" cy="8" r="5" fillOpacity="0.5" />
                    <circle cx="24" cy="16" r="5" fillOpacity="0.5" />
                    <circle cx="16" cy="24" r="5" fillOpacity="0.5" />
                    <circle cx="8" cy="16" r="5" fillOpacity="0.5" />
                    <circle cx="16" cy="16" r="4" />
                  </svg>
                )}
              </span>
              {seen && (
                <span className={styles.tag} aria-hidden="true">
                  {seen === "bug" ? "bug" : seen === "caught" ? "+1" : "bee"}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className={styles.hint}>
        {round < 0 ? "Get ready…" : "Tap each bee as it pops up. Don't touch the bugs."}
      </p>

      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {done && (problem || saving) && (
        <button type="button" className={styles.retry} disabled={saving} onClick={() => void save(taps.current)}>
          {saving ? "Saving…" : "Save my game"}
        </button>
      )}
    </section>
  );
}
