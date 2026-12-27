"use client";
import { useState } from "react";
import { MAX_SEARCH } from "@/lib/search/types";
import { Results } from "./Results";
import { useSearch } from "./useSearch";

/** Finds a part of one book the reader remembers, in their own words. */
export function BookSearch({ bookId, chapters, position, onGo }: { bookId: string; chapters: string[]; position: number; onGo: (paragraph: number) => void }) {
  const [text, setText] = useState("");
  const search = useSearch(bookId);
  return (
    <div className="stack">
      <form className="row tight" role="search" onSubmit={(e) => { e.preventDefault(); search.run(text); }}>
        <input type="search" aria-label="Find a part you remember" placeholder="Find a part you remember" maxLength={MAX_SEARCH} value={text} onChange={(e) => { setText(e.target.value); if (!e.target.value) search.clear(); }} />
        <button className="button" disabled={search.busy || text.trim().length < 2}>Find</button>
      </form>
      {(search.busy || search.answer || search.problem) && <Results search={search} here={{ chapters, position, onGo }} />}
    </div>
  );
}
