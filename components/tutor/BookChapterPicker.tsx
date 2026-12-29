"use client";

import Link from "next/link";
import type { LibraryItem } from "@/lib/types";
import { BookOpenIcon, LockIcon } from "./TutorIcons";
import styles from "./BookChapterPicker.module.css";

export interface BookChapterPickerProps {
  library: LibraryItem[];
  selectedBookId?: string | null;
  selectedChapter?: number | null;
  onSelectBook: (bookId: string) => void;
  onSelectChapter: (chapter: number | null) => void;
  className?: string;
}

export function BookChapterPicker({
  library,
  selectedBookId,
  selectedChapter,
  onSelectBook,
  onSelectChapter,
  className,
}: BookChapterPickerProps) {
  const currentItem = library.find((i) => i.book_id === selectedBookId) ?? library[0];
  const maxChapter = currentItem ? Math.max(0, currentItem.furthest_chapter ?? 0) : 0;

  if (library.length === 0) {
    return (
      <div className={`${styles.container} ${className ?? ""}`.trim()}>
        <div className={styles.header}>
          <h3 className={styles.title}>
            <BookOpenIcon size={20} />
            <span>Add a book first</span>
          </h3>
        </div>
        <p className={styles.emptyLibrary}>
          Your library is empty. <Link href="/library">Pick a free book or add your own</Link>, then come back.
        </p>
      </div>
    );
  }

  return (
    <div className={`${styles.container} ${className ?? ""}`.trim()} role="region" aria-label="Book and Chapter Picker">
      <div className={styles.header}>
        <h3 className={styles.title}>
          <BookOpenIcon size={20} />
          <span>Pick a chapter</span>
        </h3>
        <span className={styles.spoilerBadge}>
          <LockIcon size={14} />
          <span>No spoilers</span>
        </span>
      </div>

      <div className={styles.pickerGrid}>
        <div className={styles.field}>
          <label htmlFor="tutor-book-select" className={styles.label}>
            Select Book
          </label>
          <select
            id="tutor-book-select"
            className={styles.select}
            value={selectedBookId ?? currentItem?.book_id ?? ""}
            onChange={(e) => onSelectBook(e.target.value)}
          >
            {library.map((item) => (
              <option key={item.book_id} value={item.book_id}>
                {item.books.title} {item.books.author ? `by ${item.books.author}` : ""}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.field}>
          <label htmlFor="tutor-chapter-select" className={styles.label}>
            Chapter Scope
          </label>
          <select
            id="tutor-chapter-select"
            className={styles.select}
            value={selectedChapter ?? ""}
            onChange={(e) => onSelectChapter(e.target.value === "" ? null : Number(e.target.value))}
          >
            <option value="">Everything I&apos;ve reached (chapters 1 – {maxChapter + 1})</option>
            {Array.from({ length: maxChapter + 1 }, (_, i) => (
              <option key={i} value={i}>
                Chapter {i + 1}
              </option>
            ))}
          </select>
        </div>
      </div>

      {currentItem && (
        <div className={styles.bookInfo}>
          <div className={styles.bookCoverFallback} aria-hidden="true">
            <BookOpenIcon size={22} />
          </div>
          <div className={styles.bookMeta}>
            <span className={styles.bookTitle}>{currentItem.books.title}</span>
            <span className={styles.bookAuthor}>
              {currentItem.books.author ?? "Unknown Author"} • {currentItem.books.genre ?? "General"} • Reached Chapter {maxChapter + 1}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
