import type { SupabaseClient } from "@supabase/supabase-js";
import type { Book, LibraryItem } from "./types";

export async function getLibrary(supabase: SupabaseClient): Promise<LibraryItem[]> {
  const { data, error } = await supabase
    .from("library_entries")
    .select("*, books(*)")
    .order("last_opened_at", { ascending: false, nullsFirst: false })
    .order("added_at", { ascending: false });
  if (error) throw new Error(`Could not load the library: ${error.message}`);
  return (data as LibraryItem[]).filter((item) => item.books);
}

/** Every ready book, shortest first. It loads at the same time as the library. */
export async function getReadyBooks(supabase: SupabaseClient): Promise<Book[]> {
  const { data, error } = await supabase.from("books").select("*").is("owner_id", null).order("word_count");
  if (error) throw new Error(`Could not load the ready books: ${error.message}`);
  return data as Book[];
}

/** The books that aren't in this library yet. */
export const notIn = (library: LibraryItem[], books: Book[]) => books.filter((book) => !library.some((item) => item.book_id === book.id));
