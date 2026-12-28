import type { Metadata } from "next";
import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { ChatRoom } from "@/components/community/ChatRoom";
import { ChapterCards } from "@/components/groups/ChapterCards";
import { BookIcon, ChatIcon, TrophyIcon, UsersIcon } from "@/components/groups/GroupIcons";
import { GroupLeaderboard } from "@/components/groups/GroupLeaderboard";
import { GroupShelf } from "@/components/groups/GroupShelf";
import { Invite, Leave, LinkCopy, People, ReportedPosts } from "@/components/groups/GroupTools";
import { JoinGroup } from "@/components/groups/JoinGroup";
import panel from "@/components/groups/Circle.module.css";
import { loadGroup } from "@/lib/groups/load";
import { milestones, niceDate } from "@/lib/groups/types";
import { getLibrary } from "@/lib/library";
import type { Ranked } from "@/lib/play/badges";
import { requireReader } from "@/lib/supabase/server";
import { themeStyle } from "@/lib/themes";
import styles from "./group.module.css";

export const metadata: Metadata = { title: "Reading group" };

const TABS = [
  { key: "chat", label: "Chat", icon: <ChatIcon /> },
  { key: "chapters", label: "Chapters", icon: <BookIcon /> },
  { key: "ranks", label: "Leaderboard", icon: <TrophyIcon /> },
  { key: "people", label: "Members", icon: <UsersIcon /> },
] as const;

export default async function GroupPage({ params, searchParams }: { params: Promise<{ groupId: string }>; searchParams: Promise<{ tab?: string | string[]; by?: string | string[] }> }) {
  const { supabase, reader } = await requireReader();
  const { group, chapters } = await loadGroup(supabase, (await params).groupId);
  const asked = await searchParams;
  const tab = TABS.find((t) => t.key === asked.tab)?.key ?? "chat";
  const month = asked.by === "month";
  const numbers = chapters.map((c) => c.position);
  const label = Object.fromEntries(chapters.map((c) => [c.position, c.title]));
  const people = group.people ?? [];
  const steps = milestones(numbers, group.startsOn, group.targetDate);
  const needsCopy = group.isMember && !group.myBookId;
  const posts = Object.values(group.posts ?? {}).reduce((sum, n) => sum + n, 0);
  const [library, profile, ranks, channel, unread] = await Promise.all([
    needsCopy ? getLibrary(supabase) : [],
    group.isMember ? null : supabase.from("profiles").select("display_name, can_be_followed").eq("id", reader.id).maybeSingle(),
    group.isMember && tab === "ranks" ? supabase.rpc("leaderboard", { this_group: group.id, whole_month: month }) : null,
    group.isMember && tab === "chat" ? supabase.rpc("get_or_create_group_channel", { p_group_id: group.id }) : null,
    group.isMember && tab !== "chat" ? supabase.rpc("unread_chats") : null,
  ]);
  const chatUnread = ((unread?.data ?? []) as { groupId: string | null; unread: number }[]).find((c) => c.groupId === group.id)?.unread ?? 0;
  if (ranks?.error) throw new Error(`Could not load the rankings: ${ranks.error.message}`);
  const cards = chapters.map((c) => {
    const count = group.posts?.[c.position] ?? 0;
    const text = count === 0 ? "No posts yet" : count === 1 ? "1 post" : `${count} posts`;
    return { position: c.position, title: c.title, href: c.position <= group.reach ? `/community/${group.id}/${c.position}` : null, note: text };
  });

  return (
    <>
      <Link className={styles.back} href="/community">← All reading circles</Link>

      <header className={styles.heading} data-theme={group.genre} style={themeStyle(group.genre)}>
        <span className={styles.emblem}><Bee outfit={group.genre} size={54} animated={false} /></span>
        <div className={styles.title}>
          <h1>{group.name}</h1>
          <p>{group.members === 1 ? "1 member" : `${group.members} members`} · {group.isPublic ? "Open reading circle" : "Private reading circle"} · {group.title}</p>
        </div>
        {group.isMember && (
          <div className={styles.cta}>
            {group.myBookId && <Link className="button" href={`/read/${group.myBookId}`}>Read</Link>}
            {group.inviteCode && <Invite code={group.inviteCode} name={group.name} />}
          </div>
        )}
      </header>
      <p className={styles.about}>{group.about || `Reading together until ${niceDate(group.targetDate)}.`}</p>

      {!group.isMember && !reader.isGuest && (
        <JoinGroup readerId={reader.id} groupId={group.id} shown={{ name: profile?.data?.display_name ?? "", canBeFollowed: profile?.data?.can_be_followed ?? false }} />
      )}
      {needsCopy && <LinkCopy groupId={group.id} title={group.title} books={library.filter((i) => i.books.owner_id === reader.id).map((i) => ({ id: i.book_id, title: i.books.title }))} />}
      {Boolean(group.reported?.length) && <ReportedPosts posts={group.reported!} label={label} />}

      <div className={styles.workspace}>
        {group.isMember && (
          <div className={styles.main}>
            <nav className={styles.tabs} aria-label="Group sections">
              {TABS.map((t) => (
                <Link key={t.key} href={t.key === "chat" ? `/community/${group.id}` : `/community/${group.id}?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined}>{t.icon}{t.label}
                  {t.key === "chat" && chatUnread > 0 && (
                    <span className={styles.badge} role="status">{chatUnread > 98 ? "99+" : chatUnread}<span className="sr-only"> unread messages</span></span>
                  )}
                </Link>
              ))}
            </nav>

            {tab === "chat" && (channel?.data
              ? <ChatRoom channelId={channel.data as string} title={`${group.name} chat`} subtitle="Share thoughts, discuss the book and cheer each other on" canModerate={group.isAdmin} canPoll={group.isAdmin} />
              : <p className={panel.empty}>We couldn&apos;t open the chat. Try again in a moment.</p>)}
            {tab === "chapters" && (
              <>
                <section className={panel.panel}>
                  <div className={panel.sectionHead}><h2>Chapter discussions</h2><span className={panel.hint}>Swipe for more. Each one opens when you reach the chapter</span></div>
                  <ChapterCards chapters={cards} />
                </section>
                <GroupShelf groupId={group.id} isAdmin={group.isAdmin} />
              </>
            )}
            {tab === "ranks" && <GroupLeaderboard groupId={group.id} ranked={(ranks?.data ?? []) as Ranked[]} people={people} numbers={numbers} month={month} />}
            {tab === "people" && <People groupId={group.id} people={people} numbers={numbers} canManage={group.isAdmin} />}
          </div>
        )}

        <aside className={styles.rail}>
          <section className={panel.panel}>
            <div className={panel.sectionHead}><h2>📅 The plan</h2><span className={panel.hint}>Finish by {niceDate(group.targetDate)}</span></div>
            <ol className={styles.steps}>
              {steps.map((s) => {
                const there = people.filter((p) => p.reach >= s.chapter).length;
                return (
                  <li key={s.chapter} data-done={group.reach >= s.chapter || undefined}>
                    <strong>By {niceDate(s.by)}</strong>
                    <span>{label[s.chapter]}</span>
                    {group.isMember && <span className={styles.dim}>{there} of {people.length} there{group.reach >= s.chapter ? ", and you are too" : ""}</span>}
                  </li>
                );
              })}
            </ol>
          </section>
          {group.isMember && (
            <section className={panel.panel}>
              <div className={panel.sectionHead}><h2>🌟 Group activity</h2></div>
              <div>
                <p className={styles.stat}><span>Readers</span><b>{people.length}</b></p>
                <p className={styles.stat}><span>Chapters</span><b>{numbers.length}</b></p>
                <p className={styles.stat}><span>Discussion posts</span><b>{posts}</b></p>
                <p className={styles.stat}><span>Your chapter</span><b>{Math.max(0, numbers.filter((n) => n <= group.reach).length)} of {numbers.length}</b></p>
              </div>
            </section>
          )}
        </aside>
      </div>

      {group.isMember && <Leave groupId={group.id} isOwner={group.isOwner} />}
    </>
  );
}
