"use client";
import { useEffect, useRef } from "react";
import styles from "./BookPicker.module.css";

export interface PickBook { id: string; title: string; author: string; ready: boolean }

interface Props {
  books: PickBook[];
  value: string;
  onChange: (id: string) => void;
}

export function BookPicker({ books, value, onChange }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const picked = books.find((b) => b.id === value);

  useEffect(() => {
    const el = dialog.current;
    const back = trigger.current;
    const refocus = () => back?.focus();
    el?.addEventListener("close", refocus);
    return () => el?.removeEventListener("close", refocus);
  }, []);

  function choose(id: string) {
    onChange(id);
    dialog.current?.close();
  }

  return (
    <div className={styles.field}>
      <span className={styles.label}>Book</span>
      <button ref={trigger} type="button" className={`button quiet ${styles.trigger}`} onClick={() => dialog.current?.showModal()}>
        {picked ? <><strong>{picked.title}</strong>{picked.author && <span className="muted small"> by {picked.author}</span>}</> : "Choose a book from your library"}
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="book-picker-title" onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
        <header className={styles.head}>
          <h2 id="book-picker-title">Pick a book</h2>
          <button type="button" className="link" onClick={() => dialog.current?.close()} aria-label="Close">✕</button>
        </header>
        <ul className={styles.list}>
          {books.map((b) => (
            <li key={b.id}>
              <button type="button" className={`${styles.item} ${b.id === value ? styles.selected : ""}`} aria-pressed={b.id === value} onClick={() => choose(b.id)}>
                <strong>{b.title}</strong>
                <span className="muted small">{b.author || "Unknown author"}{b.ready ? " · Ready to read" : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </div>
  );
}
