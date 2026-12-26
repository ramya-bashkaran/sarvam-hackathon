import type { Metadata } from "next";
import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { Invite, Leave, LinkCopy, People, ReportedPosts } from "@/components/groups/GroupTools";
import { JoinGroup } from "@/components/groups/JoinGroup";
import { loadGroup } from "@/lib/groups/load";
import { milestones, niceDate } from "@/lib/groups/types";
import { getLibrary } from "@/lib/library";
import { requireReader } from "@/lib/supabase/server";
import { themeStyle } from "@/lib/themes";

export const metadata: Metadata = { title: "Reading group" };

export default async function GroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { supabase, reader } = await requireReader();
  const { group, chapters } = await loadGroup(supabase, (await params).groupId);
  const numbers = chapters.map((c) => c.position);
  const label = Object.fromEntries(chapters.map((c) => [c.position, c.title]));
  const people = group.people ?? [];
  const steps = milestones(numbers, group.startsOn, group.targetDate);
  const needsCopy = group.isMember && !group.myBookId;
  const [library, profile] = await Promise.all([
    needsCopy ? getLibrary(supabase) : [],
    group.isMember ? null : supabase.from("profiles").select("display_name, can_be_followed").eq("id", reader.id).maybeSingle(),
  ]);

  return (
    <>
      <p><Link href="/community">All groups</Link></p>
      <section className="continue" data-theme={group.genre} style={themeStyle(group.genre)}>
        <div>
          <h1 className="group-name">{group.name}</h1>
          <p className="book-title">{group.title}</p>
          <p>{group.about || `Reading together until ${niceDate(group.targetDate)}.`}</p>
          {group.myBookId && <Link className="button" href={`/read/${group.myBookId}`}>Read</Link>}
        </div>
        <Bee outfit={group.genre} size={110} />
      </section>

      {!group.isMember && (
        <JoinGroup readerId={reader.id} groupId={group.id} shown={{ name: profile?.data?.display_name ?? "", canBeFollowed: profile?.data?.can_be_followed ?? false }} />
      )}
      {needsCopy && <LinkCopy groupId={group.id} title={group.title} books={library.filter((i) => i.books.owner_id === reader.id).map((i) => ({ id: i.book_id, title: i.books.title }))} />}
      {group.inviteCode && <div className="row"><Invite code={group.inviteCode} name={group.name} /><Link className="button quiet" href={`/leaderboard?group=${group.id}`}>Rankings</Link></div>}
      {Boolean(group.reported?.length) && <ReportedPosts posts={group.reported!} label={label} />}

      <div className="columns">
        {group.isMember && (
          <section className="card stack">
            <h2>Discussions</h2>
            <ol className="group-chapters">
              {chapters.map((c) => {
                const posts = group.posts?.[c.position] ?? 0;
                const count = posts === 0 ? "" : posts === 1 ? "1 post" : `${posts} posts`;
                return (
                  <li key={c.position}>
                    {c.position <= group.reach
                      ? <Link href={`/community/${group.id}/${c.position}`}>{c.title}</Link>
                      : <span className="muted">{c.title}</span>}
                    <span className="muted small">{c.position <= group.reach ? count || "Start it" : count ? `${count}, opens when you get here` : "Opens when you get here"}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
        <div className="stack">
          <section className="card stack">
            <h2>The plan</h2>
            <ol className="steps">
              {steps.map((s) => {
                const there = people.filter((p) => p.reach >= s.chapter).length;
                return (
                  <li key={s.chapter} data-done={group.reach >= s.chapter || undefined}>
                    <strong>By {niceDate(s.by)}</strong>
                    <span>{label[s.chapter]}</span>
                    {group.isMember && <span className="muted small">{there} of {people.length} there{group.reach >= s.chapter ? ", and you are too" : ""}</span>}
                  </li>
                );
              })}
            </ol>
          </section>
          {group.isMember && <People groupId={group.id} people={people} numbers={numbers} canRemove={group.isOwner} />}
        </div>
      </div>
      {group.isMember && <Leave groupId={group.id} isOwner={group.isOwner} />}
    </>
  );
}
