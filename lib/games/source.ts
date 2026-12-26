import type { SupabaseClient } from "@supabase/supabase-js";
import { isExtra } from "@/lib/books/extras";
import type { LibraryItem } from "@/lib/types";

/** The chapter that games and flashcards take words from: the one asked for, or where the reader is. */
export async function wordChapters(supabase: SupabaseClient, library: LibraryItem[], { book, chapter }: { book?: string; chapter?: string }) {
  const item = library.find((i) => i.book_id === book) ?? library.find((i) => i.shelf === "reading") ?? library[0];
  const { data: rows } = item
    ? await supabase.from("chapters").select("position, title").eq("book_id", item.book_id).lte("position", item.furthest_chapter).order("position")
    : { data: [] };
  const chapters = ((rows ?? []) as { position: number; title: string }[]).filter((c) => !isExtra(c.title));
  const wanted = item?.book_id === book && chapter !== undefined ? Number(chapter) : item?.chapter_position;
  return { item, chapters, at: chapters.find((c) => c.position === wanted) ?? chapters.at(-1) };
}
