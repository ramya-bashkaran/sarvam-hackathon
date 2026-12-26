"use client";
import { useState } from "react";
import type { ParsedBook } from "@/lib/books";

/** A look inside the book before it's added, so messy text shows up straight away. */
export function Preview({ book }: { book: ParsedBook }) {
  // Opening pages are mostly titles and copyright lines, so start with the longest chapter.
  const [shown, setShown] = useState(() => {
    const sizes = book.chapters.map((c) => c.paragraphs.length);
    return sizes.indexOf(Math.max(...sizes));
  });
  const chapter = book.chapters[shown] ?? book.chapters[0];
  const lang = book.language === "other" ? undefined : book.language;
  return (
    <section className="stack tight" aria-labelledby="preview">
      <h3 id="preview">Look inside</h3>
      <label>
        Chapter
        <select value={shown} lang={lang} onChange={(e) => setShown(Number(e.target.value))}>
          {book.chapters.map((c, i) => <option key={i} value={i}>{c.title}</option>)}
        </select>
      </label>
      <div className="preview book-text" lang={lang} tabIndex={0} role="region" aria-label="Start of the chapter">
        {chapter.paragraphs.slice(0, 40).map((paragraph, i) => <p key={i} data-style={chapter.styles?.[i]}>{paragraph}</p>)}
      </div>
    </section>
  );
}
