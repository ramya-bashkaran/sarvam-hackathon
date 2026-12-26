import type { SupabaseClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { groupChapters, type GroupHome } from "./types";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** A group as this reader may see it, with its chapters named from their own copy. */
export async function loadGroup(supabase: SupabaseClient, groupId: string) {
  if (!UUID.test(groupId)) notFound();
  const { data, error } = await supabase.rpc("group_home", { this_group: groupId });
  if (error) throw new Error(`Could not open the group: ${error.message}`);
  if (!data) notFound();
  const group = data as GroupHome;
  const book = group.myBookId ?? group.bookId;
  const { data: rows } = book ? await supabase.from("chapters").select("title").eq("book_id", book).order("position") : { data: null };
  return { group, chapters: groupChapters(group.chapterCount, rows ? rows.map((r) => r.title as string) : null) };
}
