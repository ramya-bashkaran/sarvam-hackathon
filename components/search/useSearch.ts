"use client";
import { useEffect, useRef, useState } from "react";
import type { SearchAnswer } from "@/lib/search/types";

/** How many more times to look while older chapters are still being read. */
const ROUNDS = 12;

export interface Search {
  busy: boolean;
  problem: string;
  answer: (SearchAnswer & { query: string }) | null;
  run: (query: string) => void;
  clear: () => void;
}

/** Searches by meaning, in one book or all of them. Results get better while older chapters are made ready. */
export function useSearch(bookId?: string): Search {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [answer, setAnswer] = useState<Search["answer"]>(null);
  const work = useRef<AbortController | null>(null);
  useEffect(() => () => work.current?.abort(), []);

  async function run(text: string) {
    const query = text.trim();
    if (query.length < 2) return;
    work.current?.abort();
    const { signal } = (work.current = new AbortController());
    setBusy(true);
    setProblem("");
    try {
      let before = Infinity;
      for (let round = 0; round < ROUNDS; round++) {
        const response = await fetch("/api/search", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, bookId }), signal,
        });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body) {
          setProblem(body?.message ?? "We couldn't search just now. Try again.");
          break;
        }
        setAnswer({ ...(body as SearchAnswer), query });
        // Stops when everything is ready, or when nothing more is getting ready.
        if (!body.waiting || body.waiting >= before) break;
        before = body.waiting;
      }
    } catch {
      if (!signal.aborted) setProblem("We couldn't reach Readora. Check your connection and try again.");
    }
    if (!signal.aborted) setBusy(false);
  }

  function clear() {
    work.current?.abort();
    setBusy(false);
    setProblem("");
    setAnswer(null);
  }

  return { busy, problem, answer, run: (query) => void run(query), clear };
}
