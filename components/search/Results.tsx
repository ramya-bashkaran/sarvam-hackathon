"use client";
import Link from "next/link";
import { linkTo, type Found } from "@/lib/search/types";
import type { Search } from "./useSearch";

const KINDS: Record<Found["kind"], string> = { passage: "In the book", note: "Your note", highlight: "Your highlight", card: "Your card" };
const short = (text: string) => (text.length > 240 ? `${text.slice(0, 240).replace(/\s+\S*$/, "")}…` : text);

interface Props {
  search: Search;
  /** Inside a book: its chapter titles, the open chapter, and how to go to a paragraph in it. */
  here?: { chapters: string[]; position: number; onGo: (paragraph: number) => void };
}

/** What a search found, closest first. */
export function Results({ search: { busy, problem, answer }, here }: Props) {
  return (
    <div className="stack">
      <p className="muted small" role="status">
        {busy ? (answer?.waiting ? `Reading ${answer.waiting} more ${answer.waiting === 1 ? "chapter" : "chapters"} to search…` : "Looking…")
          : answer && !answer.found.length ? "Nothing found yet. Try saying it another way. Only chapters you've reached are searched."
          : answer?.byWords ? "These match your words. Searching by meaning isn't available right now." : ""}
      </p>
      {problem && <p className="error" role="alert">{problem}</p>}
      {answer && answer.found.length > 0 && (
        <ul className="found">
          {answer.found.map((f) => {
            const inside = (
              <>
                <span className="muted small">{KINDS[f.kind]} · {here ? (here.chapters[f.chapter] ?? `Chapter ${f.chapter + 1}`) : `${f.bookTitle}${f.chapterTitle && `, ${f.chapterTitle}`}`}</span>
                {f.label && <strong>{f.label}</strong>}
                {f.text && <span>{short(f.text)}</span>}
              </>
            );
            const link = linkTo(f);
            return (
              <li key={`${f.kind}:${f.id}`}>
                {here && f.kind !== "card" && f.chapter === here.position ? <button onClick={() => here.onGo(f.paragraph ?? 0)}>{inside}</button>
                  : link ? <Link href={link}>{inside}</Link> : <div>{inside}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
