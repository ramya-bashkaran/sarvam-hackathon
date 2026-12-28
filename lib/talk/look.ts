import { z } from "zod";

/** What the voice agent sends when it wants to look in the book. `words` are in the language the book is written in. */
export const lookRequest = z.object({ talk: z.uuid(), words: z.string().trim().min(2).max(300) });

export const MOST_PASSAGES = 3;
const LONGEST = 500;

/** A passage short enough to talk about, cut between sentences where possible. */
export function shortPassage(text: string): string {
  if (text.length <= LONGEST) return text;
  const window = text.slice(0, LONGEST);
  const end = Math.max(...[". ", "? ", "! "].map((mark) => window.lastIndexOf(mark)));
  return end > LONGEST / 3 ? window.slice(0, end + 1) : `${window.slice(0, window.lastIndexOf(" "))}…`;
}
