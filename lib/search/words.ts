import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { keywords } from "@/lib/bee/context";
import { must } from "@/lib/must";
import { passage } from "./meaning";
import type { Found } from "./types";

/** Finds passages by their words. Used when searching by meaning isn't possible. */
export async function searchByWords(supabase: SupabaseClient, readerId: string, query: string, book: string | null): Promise<Found[]> {
  const words = keywords(query);
  if (!words.length) return [];
  let entries = supabase.from("library_entries").select("book_id, furthest_chapter, books(title)").eq("user_id", readerId).not("last_opened_at", "is", null);
  if (book) entries = entries.eq("book_id", book);
  const books = must(await entries.order("last_opened_at", { ascending: false }).limit(5)) as unknown as { book_id: string; furthest_chapter: number; books: { title: string } | null }[];
  const perBook = await Promise.all(books.map(async (b) => {
    const hits = (must(await supabase.rpc("find_passages", { book: b.book_id, words, last_chapter: b.furthest_chapter, max_results: book ? 8 : 3 })) ?? []) as { chapter_position: number; paragraph: number; content: string }[];
    if (!hits.length) return [];
    const titles = must(await supabase.from("chapters").select("position, title").eq("book_id", b.book_id).in("position", hits.map((h) => h.chapter_position))) as { position: number; title: string }[];
    return hits.map((h) => passage({ ...h, book_id: b.book_id, book_title: b.books?.title ?? "", chapter_title: titles.find((t) => t.position === h.chapter_position)?.title ?? "" }));
  }));
  return perBook.flat();
}
