"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Glyph } from "@/components/Glyph";
import styles from "./MagicSearch.module.css";

// Where the twinkling stars sit behind the bar (percent from the left and top). Fixed, so the page renders the same every time.
const STARS = [
  [4, 20], [12, 75], [21, 30], [30, 88], [39, 10], [47, 70], [56, 25], [65, 90], [73, 15], [81, 60], [89, 82], [96, 22],
] as const;

interface Props {
  text: string;
  onText: (text: string) => void;
  maxLength?: number;
  /** What the closed bar says. */
  label: string;
  placeholder: string;
  inputLabel: string;
  /** Said on the button that closes the panel. */
  applyLabel?: string;
  onClear: () => void;
  /** Runs when Enter is pressed in the box. The panel closes either way. */
  onSubmit?: () => void;
  /** Keeps the bar to a readable width and centres it. */
  narrow?: boolean;
  /** The filters, shown inside the panel. */
  children: ReactNode;
}

/** A search bar that opens into a panel with a search box and the filters it is given. */
export function MagicSearch({ text, onText, maxLength = 80, label, placeholder, inputLabel, applyLabel = "Show results", onClear, onSubmit, narrow, children }: Props) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const panel = useId();

  // Closes when the reader clicks elsewhere or presses Escape.
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) setTimeout(() => field.current?.focus(), 250);
  }

  return (
    <div className={`${styles.root} ${narrow ? styles.narrow : ""}`}>
      <div className={styles.sky} aria-hidden="true">
        {STARS.map(([x, y], i) => (
          <span key={i} className={styles.star} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${(i % 4) * 0.7}s` }}>{i % 2 ? "✦" : "·"}</span>
        ))}
      </div>
      <div className={styles.bar}>
        <div className={styles.wrapper} data-open={open || undefined} ref={wrapper}>
          <button type="button" className={styles.trigger} aria-expanded={open} aria-controls={panel} onClick={toggle}>
            <Glyph name="search" size={22} />
            <span className={styles.triggerText}>{open ? "Explore your filters…" : label}</span>
            <span className={styles.arrow} aria-hidden="true">⌄</span>
            <span className={`${styles.sparkle} ${styles.one}`} aria-hidden="true">✦</span>
            <span className={`${styles.sparkle} ${styles.two}`} aria-hidden="true">✧</span>
          </button>

          <div className={styles.dropdown} id={panel} inert={!open}>
            <div className={styles.inner}>
              <label className={styles.box}>
                <Glyph name="search" size={18} />
                <input
                  ref={field} type="search" value={text} maxLength={maxLength}
                  onChange={(e) => onText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    onSubmit?.();
                    setOpen(false);
                  }}
                  placeholder={placeholder} aria-label={inputLabel}
                />
                <Glyph name="sparkle" size={16} />
              </label>

              <div className={styles.filterHead}>
                <h2>Refine your discovery</h2>
                <span>FILTERS</span>
              </div>

              {children}

              <div className={styles.actions}>
                <button type="button" className={styles.clear} onClick={onClear}>↺ Clear all filters</button>
                <button type="button" className={styles.apply} onClick={() => setOpen(false)}>{applyLabel}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
