import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "@/lib/must";
import { embed } from "@/lib/sarvam/embed";
import { partsOf, type Found } from "./types";

/** Chapters made ready in one go, and how many at once. */
const CHAPTERS = 8;
const TOGETHER = 4;
const SAVED = 60;

const thousands = (texts: string[]) => Math.max(1, Math.ceil(texts.reduce((sum, t) => sum + t.length, 0) / 1000));

/** Uses up some of today's limit. False when there is none left. */
const claim = async (supabase: SupabaseClient, amount: number) => Boolean(must(await supabase.rpc("claim_meaning", { amount })));

/** Another tab may have saved the same thing first, which is fine. */
function saved({ error }: { error: { code: string; message: string } | null }) {
  if (error && error.code !== "23505") throw new Error(error.message);
}

async function readChapter(supabase: SupabaseClient, book: string, position: number): Promise<boolean> {
  const row = must(await supabase.from("chapters").select("paragraphs").eq("book_id", book).eq("position", position).maybeSingle()) as { paragraphs: string[] } | null;
  if (!row?.paragraphs.length) return false;
  const parts = partsOf(row.paragraphs);
  const texts = parts.map((p) => p.text);
  if (!(await claim(supabase, thousands(texts)))) return false;
  const meanings = await embed(texts, "text");
  saved(await supabase.from("chapter_meanings").insert({ book_id: book, chapter_position: position, paragraphs: row.paragraphs.length, starts: parts.map((p) => p.start), meanings }));
  return true;
}

/** Makes chapters the reader has reached ready to search, newest first. Answers with how many still wait. */
export async function readBooks(supabase: SupabaseClient, book: string | null): Promise<number> {
  const gaps = (must(await supabase.rpc("meaning_gaps", { book, most: CHAPTERS })) ?? []) as { book_id: string; chapter_position: number; waiting: number }[];
  const todo = [...gaps];
  let ready = 0;
  let stopped = false;
  await Promise.all(Array.from({ length: TOGETHER }, async () => {
    for (let next = todo.shift(); next && !stopped; next = todo.shift()) {
      if (await readChapter(supabase, next.book_id, next.chapter_position)) ready++;
      else stopped = true;
    }
  }));
  // When today's limit is used up, waiting longer won't help.
  return stopped ? 0 : (gaps[0]?.waiting ?? 0) - ready;
}

/** Makes the reader's notes and cards ready to search. */
export async function readSaved(supabase: SupabaseClient): Promise<void> {
  const gaps = (must(await supabase.rpc("saved_gaps", { most: SAVED })) ?? []) as { kind: string; id: string; content: string }[];
  if (!gaps.length || !(await claim(supabase, thousands(gaps.map((g) => g.content))))) return;
  const meanings = await embed(gaps.map((g) => g.content), "text");
  // One kind at a time, because rows sent together need the same fields.
  for (const column of ["annotation_id", "card_id"] as const) {
    const rows = gaps.flatMap((g, i) => ((g.kind === "card") === (column === "card_id") ? [{ [column]: g.id, meaning: meanings[i] }] : []));
    if (rows.length) saved(await supabase.from("saved_meanings").insert(rows));
  }
}

export interface NearPassage {
  book_id: string;
  book_title: string;
  chapter_position: number;
  chapter_title: string;
  paragraph: number;
  last_paragraph: number;
  content: string;
  distance: number;
}

/** What a question means, or null when today's limit is used up. */
export async function readQuestion(supabase: SupabaseClient, question: string, signal?: AbortSignal): Promise<string | null> {
  return (await claim(supabase, 1)) ? (await embed([question], "query", signal))[0] : null;
}

export async function nearPassages(supabase: SupabaseClient, query: string, book: string | null, most: number): Promise<NearPassage[]> {
  return (must(await supabase.rpc("search_books", { query, book, most })) ?? []) as NearPassage[];
}

/** Passages, notes and cards closest to a question. */
export async function searchByMeaning(supabase: SupabaseClient, query: string, book: string | null): Promise<Found[]> {
  const [passages, kept] = await Promise.all([
    nearPassages(supabase, query, book, 6),
    supabase.rpc("search_saved", { query, book, most: 4 }),
  ]);
  const rows = (must(kept) ?? []) as { kind: "note" | "highlight" | "card"; id: string; book_id: string | null; book_title: string; chapter_position: number; paragraph: number | null; label: string; content: string; distance: number }[];
  const both = [
    ...passages.map((p) => ({ distance: p.distance, found: passage(p) })),
    ...rows.map((r) => ({
      distance: r.distance,
      found: { kind: r.kind, id: r.id, bookId: r.book_id, bookTitle: r.book_title, chapter: r.chapter_position, chapterTitle: "", paragraph: r.paragraph, label: r.label, text: r.content } satisfies Found,
    })),
  ];
  return both.sort((a, b) => a.distance - b.distance).map((b) => b.found);
}

export const passage = (p: Omit<NearPassage, "last_paragraph" | "distance">): Found => ({
  kind: "passage", id: `${p.book_id}:${p.chapter_position}:${p.paragraph}`, bookId: p.book_id, bookTitle: p.book_title,
  chapter: p.chapter_position, chapterTitle: p.chapter_title, paragraph: p.paragraph, label: "", text: p.content,
});
