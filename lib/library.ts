import type { SupabaseClient } from "@supabase/supabase-js";
import type { LibraryItem } from "./types";

export async function getLibrary(supabase: SupabaseClient): Promise<LibraryItem[]> {
  const { data, error } = await supabase
    .from("library_entries")
    .select("*, books(*)")
    .order("last_opened_at", { ascending: false, nullsFirst: false })
    .order("added_at", { ascending: false });
  if (error) throw new Error(`Could not load the library: ${error.message}`);
  return (data as LibraryItem[]).filter((item) => item.books);
}
