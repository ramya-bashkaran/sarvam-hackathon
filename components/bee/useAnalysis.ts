"use client";
import { useEffect, useRef, useState } from "react";
import { THEMES, type ThemeKey } from "@/lib/themes";
import type { Book } from "@/lib/types";

/** Asks for a genre the first time a reader opens their own book. The book stays readable throughout. */
export function useAnalysis(book: Book, readerId: string) {
  const needed = book.analysis_status === "pending" && book.owner_id === readerId;
  const [genre, setGenre] = useState<ThemeKey>(book.genre);
  const [state, setState] = useState<"idle" | "working" | "changed">(needed ? "working" : "idle");
  const asked = useRef(false);

  useEffect(() => {
    if (!needed || asked.current) return;
    asked.current = true;
    fetch(`/api/books/${book.id}/analyse`, { method: "POST" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((result) => {
        const suggested = result?.genre;
        if (!result?.changed || !(suggested in THEMES)) return setState("idle");
        setGenre(suggested);
        setState(suggested === "general" ? "idle" : "changed");
      })
      .catch(() => setState("idle"));
  }, [needed, book.id]);

  return { genre, state };
}
