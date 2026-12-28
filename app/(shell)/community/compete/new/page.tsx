import type { Metadata } from "next";
import { requireFullReader } from "@/lib/community/guard";
import { CreateCompetitionForm, type MyBook, type MyClub } from "@/components/community/CreateCompetitionForm";

export const metadata: Metadata = { title: "Start a competition | Readora Community" };

interface MemberRow { role: string; groups: { id: string; name: string; owner_id: string } | null }
interface EntryRow { book_id: string; furthest_chapter: number; books: { title: string; language: string; chapter_count: number; owner_id: string | null } | null }

export default async function NewCompetitionPage() {
  const { supabase, reader } = await requireFullReader();
  const [members, entries] = await Promise.all([
    supabase.from("group_members").select("role, groups(id, name, owner_id)").eq("user_id", reader.id).is("removed_at", null),
    supabase.from("library_entries").select("book_id, furthest_chapter, books(title, language, chapter_count, owner_id)").eq("user_id", reader.id),
  ]);
  const clubs: MyClub[] = ((members.data ?? []) as unknown as MemberRow[])
    .filter((m) => m.groups && (m.role === "admin" || m.groups.owner_id === reader.id))
    .map((m) => ({ id: m.groups!.id, name: m.groups!.name }));
  const books: MyBook[] = ((entries.data ?? []) as unknown as EntryRow[])
    .filter((e) => e.books && e.books.chapter_count > 0)
    .map((e) => ({ id: e.book_id, title: e.books!.title, language: e.books!.language, reached: Math.min(e.furthest_chapter, e.books!.chapter_count - 1), chapters: e.books!.chapter_count, ready: e.books!.owner_id === null }));
  return <CreateCompetitionForm clubs={clubs} books={books} />;
}
