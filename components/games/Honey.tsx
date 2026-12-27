"use client";
import { useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";
import styles from "./Honey.module.css";

/** Quiet time before the first drop, in ms. */
const LEAD = 900;
/** How far from the basket's middle, in per cent of the field, a drop is still caught. */
const REACH = 14;
/** One arrow key press or button press, in per cent. */
const STEP = 8;
/** Where the drops land, in per cent down the field. */
const FLOOR = 80;

const clamp = (n: number) => Math.max(8, Math.min(92, n));

export function Honey({ game, onEnd }: { game: Extract<Game, { kind: "honey" }>; onEnd: (won: Won) => void }) {
  const { drops, win, lose, fall } = game.puzzle;
  const [view, setView] = useState({ t: -LEAD, caught: 0, missed: 0 });
  const [x, setX] = useState(50);
  const [flash, setFlash] = useState<{ n: number; good: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const [log, setLog] = useState<number[] | null>(null);
  const basket = useRef(50);
  const field = useRef<HTMLDivElement>(null);
  const saveRef = useRef<(hits: number[]) => Promise<void>>(async () => {});

  function move(to: number) {
    basket.current = clamp(to);
    setX(basket.current);
  }

  // The finished log goes to the database, which works out the result.
  async function save(hits: number[]) {
    setSaving(true);
    setProblem("");
    const { data, error } = await createClient().rpc("finish_honey", { game: game.id, hits });
    setSaving(false);
    if (error) return setProblem("We couldn't save your game. Press the button to try again.");
    onEnd(data as Won);
  }
  useEffect(() => {
    saveRef.current = save;
  });

  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    // Readers who prefer less motion get slower drops, and the same game.
    const slow = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.6 : 1;
    const hits: number[] = [];
    let t = -LEAD, caught = 0, missed = 0, resolved = 0;
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      // A hidden tab pauses the game rather than dropping everything at once.
      t += Math.min(now - last, 100) * slow;
      last = now;
      let landed: boolean | null = null;
      while (resolved < drops.length && drops[resolved].at + fall <= t) {
        const drop = drops[resolved];
        const near = Math.abs(drop.x - basket.current) < REACH;
        if (near) hits.push(resolved);
        // Honey caught is a catch. Honey missed, or a leaf caught, is a miss.
        if (near && !drop.leaf) {
          caught++;
          landed = true;
        } else if (near || !drop.leaf) {
          missed++;
          landed = false;
        }
        resolved++;
        if (caught >= win || missed >= lose) break;
      }
      setView({ t, caught, missed });
      if (landed !== null) setFlash({ n: resolved, good: landed });
      if (caught >= win || missed >= lose || resolved >= drops.length) {
        setLog(hits);
        void saveRef.current(hits);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [drops, fall, win, lose]);

  return (
    <section className={styles.section} aria-label="Catch the honey">
      <div className={styles.hud} role="status">
        <span>
          Caught <strong>{view.caught}</strong>/{win}
        </span>
        <span>
          Missed <strong>{view.missed}</strong>/{lose}
        </span>
      </div>
      <div className={styles.progress} aria-hidden="true">
        <div className={styles.bar} style={{ width: `${(view.caught / win) * 100}%` }} />
      </div>

      <div
        ref={field}
        className={styles.field}
        tabIndex={0}
        role="group"
        aria-label="Honey field. Press the left and right arrow keys to move the basket."
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          move(basket.current + (e.key === "ArrowLeft" ? -STEP : STEP));
        }}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          move(((e.clientX - box.left) / box.width) * 100);
        }}
      >
        {drops.map((drop, n) =>
          drop.at <= view.t && view.t < drop.at + fall ? (
            <span
              key={n}
              className={drop.leaf ? styles.leaf : styles.honey}
              style={{ left: `${drop.x}%`, top: `${((view.t - drop.at) / fall) * FLOOR}%` }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
                <path d={drop.leaf ? "M4 20C4 9 10 4 21 4c0 11-5 17-15 17l-1 1-1-2Z" : "M12 2C8 8 5 11 5 15a7 7 0 0 0 14 0c0-4-3-7-7-13Z"} />
              </svg>
            </span>
          ) : null,
        )}
        <div
          key={flash?.n}
          className={`${styles.basket} ${flash ? (flash.good ? styles.good : styles.bad) : ""}`}
          style={{ left: `${x}%` }}
          aria-hidden="true"
        >
          <Bee size={44} action={flash?.good ? "dance" : "idle"} />
          <span className={styles.weave} />
        </div>
      </div>

      <div className={styles.buttons}>
        <button type="button" className={styles.move} onClick={() => move(basket.current - STEP)}>
          ← Left
        </button>
        <button type="button" className={styles.move} onClick={() => move(basket.current + STEP)}>
          Right →
        </button>
      </div>

      <p className={styles.hint}>Move your mouse or finger, press the arrow keys, or use the buttons to catch the honey. Leaves count against you.</p>

      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {log && (problem || saving) && (
        <button type="button" className={styles.move} disabled={saving} onClick={() => void save(log)}>
          {saving ? "Saving…" : "Save my game"}
        </button>
      )}
    </section>
  );
}
