"use client";
import { useEffect } from "react";

/** Questions being got ready, so a talk that starts meanwhile waits for the same one and it isn't paid for twice. */
const working = new Map<string, Promise<unknown>>();
const asked = new Set<string>();

export function getReady(bookId: string, chapter: number, language: "en" | "ta"): void {
  const key = `${bookId}:${chapter}:${language}`;
  if (asked.has(key)) return;
  asked.add(key);
  working.set(key, fetch("/api/talk/prepare", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId, chapter, language }),
  }).catch(() => asked.delete(key)).finally(() => working.delete(key)));
}

export const untilReady = (bookId: string, chapter: number, language: "en" | "ta") => working.get(`${bookId}:${chapter}:${language}`);

/** Gets BookieBee's opening question ready once the reader is at the end of a chapter and stays there for a moment. */
export function useReadyAtEnd(bookId: string, chapter: number, language: "en" | "ta", ended: boolean) {
  useEffect(() => {
    if (!ended) return;
    // Flicking past the end on the way to another chapter shouldn't cost anything.
    const timer = setTimeout(() => getReady(bookId, chapter, language), 1500);
    return () => clearTimeout(timer);
  }, [bookId, chapter, language, ended]);
}
