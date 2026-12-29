import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Discussion } from "@/components/groups/Discussion";
import { loadGroup } from "@/lib/groups/load";
import type { Post } from "@/lib/groups/types";
import { requireReader } from "@/lib/supabase/server";
import { asLanguage } from "@/lib/languages";

export const metadata: Metadata = { title: "Discussion" };

export default async function DiscussionPage({ params }: { params: Promise<{ groupId: string; chapter: string }> }) {
  const { groupId, chapter: asked } = await params;
  if (!/^\d{1,3}$/.test(asked)) notFound();
  const at = Number(asked);
  const { supabase, reader } = await requireReader();
  const { group, chapters } = await loadGroup(supabase, groupId);
  const chapter = chapters.find((c) => c.position === at);
  if (!group.isMember || !chapter) notFound();
  const [talk, cards, profile] = await Promise.all([
    supabase.rpc("group_talk", { this_group: groupId, chapter: at }),
    group.myBookId ? supabase.from("cards").select("id, name, chapter_position").eq("user_id", reader.id).eq("book_id", group.myBookId).lte("chapter_position", at).order("created_at", { ascending: false }).limit(50) : { data: [] },
    supabase.from("profiles").select("language").eq("id", reader.id).maybeSingle(),
  ]);
  if (talk.error) throw new Error(`Could not open the discussion: ${talk.error.message}`);

  return (
    <>
      <p><Link href={`/community/${groupId}`}>{group.name}</Link></p>
      <h1>{chapter.title}</h1>
      {talk.data === null ? (
        <p className="notice">This discussion opens when you reach the chapter. {group.myBookId && <Link href={`/read/${group.myBookId}`}>Keep reading</Link>}</p>
      ) : (
        <Discussion key={at} groupId={groupId} chapter={at} initial={talk.data as Post[]} cards={(cards.data ?? []) as { id: string; name: string }[]} isAdmin={group.isAdmin} language={asLanguage(profile.data?.language)} />
      )}
    </>
  );
}
