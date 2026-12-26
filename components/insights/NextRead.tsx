"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/library/BookCover";
import type { NextBook } from "@/lib/insights/recommend";
import { createClient } from "@/lib/supabase/client";

/** One suggestion, with the reason for it. */
export function NextRead({ next }: { next: NextBook }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "opening" | "failed">("idle");
  const { book, reason, owned } = next;

  async function open() {
    setState("opening");
    if (!owned) {
      const { error } = await createClient().from("library_entries").insert({ book_id: book.id, shelf: "reading" });
      // 23505: it's already in the library, perhaps from another tab.
      if (error && error.code !== "23505") return setState("failed");
    }
    router.push(`/read/${book.id}`);
  }

  return (
    <section className="card next-read" aria-labelledby="next-read">
      <div className="next-cover" aria-hidden="true"><BookCover book={book} theme={book.genre} /></div>
      <div className="stack">
        <h2 id="next-read">Read next</h2>
        <p><strong className="book-title">{book.title}</strong></p>
        <p>{reason}</p>
        {book.description && <p className="muted small">{book.description}</p>}
        {state === "failed" && <p className="error" role="alert">We couldn&apos;t open that book. Try again.</p>}
        <button className="button" disabled={state === "opening"} onClick={() => void open()}>{state === "opening" ? "Opening…" : "Start reading"}</button>
      </div>
    </section>
  );
}
