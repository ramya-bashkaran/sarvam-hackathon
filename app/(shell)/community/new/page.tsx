import type { Metadata } from "next";
import Link from "next/link";
import { GroupForm } from "@/components/groups/GroupForm";
import { requireFullReader } from "@/lib/community/guard";
import { getLibrary } from "@/lib/library";
import { today } from "@/lib/recall/types";

export const metadata: Metadata = { title: "Start a group" };

export default async function NewGroupPage() {
  const { supabase, reader } = await requireFullReader();
  const [library, profile] = await Promise.all([getLibrary(supabase), supabase.from("profiles").select("display_name, can_be_followed").eq("id", reader.id).maybeSingle()]);
  return (
    <>
      <h1>Start a group</h1>
      {library.length === 0 ? <p className="notice">Pick a book first. <Link href="/library">Open your library</Link> and choose a free classic, or add your own.</p> : (
        <GroupForm readerId={reader.id} today={today()} books={library.map((i) => ({ id: i.book_id, title: i.books.title, author: i.books.author, ready: i.books.owner_id === null }))}
          shown={{ name: profile.data?.display_name ?? "", canBeFollowed: profile.data?.can_be_followed ?? false }} />
      )}
    </>
  );
}
