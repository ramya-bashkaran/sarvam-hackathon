"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Which chapter the word games and flashcards use. */
export function WordSource({ path, books, book, chapters, chapter }: {
  path: "/play" | "/practise"; books: { id: string; title: string }[]; book: string; chapters: { position: number; title: string }[]; chapter: number;
}) {
  const router = useRouter();
  const [waiting, start] = useTransition();
  const go = (to: string) => start(() => router.replace(to, { scroll: false }));
  return (
    <fieldset className="word-source" disabled={waiting}>
      <legend>Words from</legend>
      <label>
        Book
        <select value={book} onChange={(e) => go(`${path}?book=${e.target.value}`)}>
          {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
        </select>
      </label>
      <label>
        Chapter
        <select value={chapter} onChange={(e) => go(`${path}?book=${book}&chapter=${e.target.value}`)}>
          {chapters.map((c) => <option key={c.position} value={c.position}>{c.title}</option>)}
        </select>
      </label>
    </fieldset>
  );
}
