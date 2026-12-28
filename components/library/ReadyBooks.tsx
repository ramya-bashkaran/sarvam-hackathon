"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types";
import { BookCover } from "./BookCover";

/** Free books that open with one tap. */
export function ReadyBooks({ books, title = "Ready to read" }: { books: Book[]; title?: string }) {
  const router = useRouter();
  const [opening, setOpening] = useState("");
  const [problem, setProblem] = useState("");
  if (books.length === 0) return null;

  async function open(book: Book) {
    setOpening(book.id);
    setProblem("");
    router.prefetch(`/read/${book.id}`); // The loading screen is then ready before the book is.
    const { error } = await createClient().from("library_entries").insert({ book_id: book.id, shelf: "reading" });
    // 23505: it's already in the library, perhaps from another tab.
    if (error && error.code !== "23505") {
      setProblem("We couldn't open that book. Try again.");
      setOpening("");
    } else router.push(`/read/${book.id}`);
  }

  return (
    <section className="stack">
      <h2>{title}</h2>
      <p>Free classics, picked for you to start with.</p>
      {problem && <p className="error" role="alert">{problem}</p>}
      <ul className="ready">
        {books.map((book) => (
          <li key={book.id}>
            <button disabled={opening !== ""} aria-busy={opening === book.id || undefined} aria-label={`Read ${book.title}`} aria-describedby={`about-${book.id}`} onClick={() => void open(book)}>
              <BookCover book={book} theme={book.genre} />
            </button>
            <p id={`about-${book.id}`} className="small">{opening === book.id ? "Opening…" : book.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
