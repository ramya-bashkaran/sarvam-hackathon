import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** What a reader has already done that BookieBee can pick up on. */
export interface About {
  /** Their highlights and notes in this chapter. */
  marks: string[];
  /** Ideas they kept from other books. */
  ideas: string[];
}

const MOST_MARKS = 5;
const MOST_IDEAS = 3;
const short = (text: string, max: number) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, line.lastIndexOf(" ", max))}…` : line;
};

/** Reads the reader's own marks and cards. A talk works without them, so a failure is only logged. */
export async function aboutReader(supabase: SupabaseClient, readerId: string, bookId: string, chapter: number): Promise<About> {
  const [marks, cards] = await Promise.all([
    supabase.from("annotations").select("quote, note").eq("user_id", readerId).eq("book_id", bookId).eq("chapter_position", chapter).neq("kind", "bookmark")
      .order("created_at", { ascending: false }).limit(MOST_MARKS),
    supabase.from("cards").select("name, idea, book_title").eq("user_id", readerId).or(`book_id.neq.${bookId},book_id.is.null`)
      .order("created_at", { ascending: false }).limit(MOST_IDEAS),
  ]);
  if (marks.error || cards.error) console.error("A talk started without the reader's own notes", (marks.error ?? cards.error)!.message);
  return {
    marks: ((marks.data ?? []) as { quote: string; note: string }[]).map(({ quote, note }) =>
      [quote.trim() && `marked "${short(quote, 160)}"`, note.trim() && `wrote "${short(note, 160)}"`].filter(Boolean).join(" and ")).filter(Boolean),
    ideas: ((cards.data ?? []) as { name: string; idea: string; book_title: string }[]).map((c) => `${short(c.name, 80)} (from ${short(c.book_title, 80)}): ${short(c.idea, 160)}`),
  };
}

/** As the model reads them. "none" keeps an empty list from looking like a mistake. */
export const asList = (lines: string[]) => lines.map((line) => `- ${line}`).join("\n") || "none";
