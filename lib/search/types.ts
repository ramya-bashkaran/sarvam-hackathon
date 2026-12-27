import { z } from "zod";

export const MAX_SEARCH = 300;
export const searchRequest = z.object({
  /** Left out when the reader only opened a book, so its chapters are made ready. */
  query: z.string().trim().min(2).max(MAX_SEARCH).optional(),
  /** Left out to search every book. */
  bookId: z.uuid().optional(),
});

export interface Found {
  kind: "passage" | "note" | "highlight" | "card";
  id: string;
  bookId: string | null;
  bookTitle: string;
  chapter: number;
  chapterTitle: string;
  paragraph: number | null;
  /** The reader's own note, or the name of a card. */
  label: string;
  text: string;
}

export interface SearchAnswer {
  found: Found[];
  /** Chapters the reader has reached that can't be searched yet. */
  waiting: number;
  /** True when only matching words were looked for. */
  byWords: boolean;
}

/** Where a result opens. */
export const linkTo = (f: Found): string | null =>
  f.kind === "card" ? `/library/cards/${f.id}` : f.bookId && `/read/${f.bookId}?chapter=${f.chapter}&p=${f.paragraph ?? 0}`;

/** About how many characters go together. Short enough to point at one place, long enough to mean something. */
const PART = 500;
const MOST_PARTS = 1500;

export interface Part {
  start: number;
  text: string;
}
/** Cuts a chapter into parts to search. Each starts at a paragraph and ends where the next begins. */
export function partsOf(paragraphs: string[]): Part[] {
  const size = Math.max(PART, paragraphs.reduce((sum, p) => sum + p.length, 0) / MOST_PARTS);
  const parts: Part[] = [];
  paragraphs.forEach((text, start) => {
    const last = parts.at(-1);
    if (last && last.text.length < size) last.text += `\n${text}`;
    else parts.push({ start, text });
  });
  return parts;
}
