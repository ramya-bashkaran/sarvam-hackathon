"use client";
import Link from "next/link";
import { useRef } from "react";
import styles from "./ChapterCards.module.css";

export interface ChapterCard {
  position: number;
  title: string;
  /** Where the discussion is, or null while the reader hasn't reached the chapter. */
  href: string | null;
  note: string;
}

/** The chapters as cards you swipe sideways, or step through with the arrows. */
export function ChapterCards({ chapters }: { chapters: ChapterCard[] }) {
  const track = useRef<HTMLUListElement>(null);
  const step = (direction: 1 | -1) => track.current?.scrollBy({ left: direction * track.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <div className={styles.wrap}>
      <button type="button" className={styles.arrow} aria-label="Earlier chapters" onClick={() => step(-1)}>‹</button>
      <ul ref={track} className={styles.track} aria-label="Chapters, swipe sideways">
        {chapters.map((c) => (
          <li key={c.position} className={styles.card} data-locked={c.href ? undefined : true}>
            <span className={styles.number}>Chapter {c.position + 1}</span>
            <strong className={styles.title}>{c.title}</strong>
            <span className={styles.note}>{c.note}</span>
            {c.href ? <Link className={styles.go} href={c.href}>Open discussion →</Link> : <span className={styles.lock}>🔒 Opens when you get here</span>}
          </li>
        ))}
      </ul>
      <button type="button" className={styles.arrow} aria-label="Later chapters" onClick={() => step(1)}>›</button>
    </div>
  );
}
