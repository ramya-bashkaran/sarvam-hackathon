import type { Metadata } from "next";
import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { GroupTile } from "@/components/groups/GroupTile";
import type { Group } from "@/lib/groups/types";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Community" };

export default async function CommunityPage() {
  const { supabase } = await requireReader();
  const { data, error } = await supabase.rpc("groups_list");
  if (error) throw new Error(`Could not load the groups: ${error.message}`);
  const { mine, open } = data as { mine: Group[]; open: Group[] };
  const list = (groups: Group[]) => <ul className="model-cards">{groups.map((group) => <li key={group.id}><GroupTile group={group} /></li>)}</ul>;

  return (
    <>
      <div className="row spread"><h1>Community</h1>{mine.length > 0 && <Link className="button" href="/community/new">Start a group</Link>}</div>
      {mine.length > 0 ? <section><h2>Your groups</h2>{list(mine)}</section> : (
        <section className="empty">
          <Bee outfit="children" size={132} />
          <h2>Read a book together</h2>
          <p>Pick a book and a date, and send your friends a link. Each chapter&apos;s discussion opens when you reach it, so nobody spoils the story.</p>
          <Link className="button" href="/community/new">Start a group</Link>
        </section>
      )}
      {open.length > 0 && <section><h2>Groups you can join</h2>{list(open)}</section>}
    </>
  );
}
