import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { namesIn } from "@/lib/names";

/** The names in a chapter this reader has reached. Listening works without them, so any problem just gives none. */
export async function namesFor(supabase: SupabaseClient, readerId: string, bookId: string, chapter: number): Promise<string[]> {
  try {
    const { book } = await checkReading(supabase, readerId, { bookId, chapter, wholeBook: false });
    const row = must(await supabase.from("chapters").select("title, paragraphs").eq("book_id", bookId).eq("position", chapter).maybeSingle()) as { title: string; paragraphs: string[] } | null;
    return namesIn([book.title, book.author ?? "", row?.title ?? ""], row?.paragraphs ?? []);
  } catch (error) {
    if (!(error instanceof BeeProblem)) console.error("Listening without the chapter's names", (error as Error).message);
    return [];
  }
}
