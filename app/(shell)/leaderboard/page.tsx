import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Avatar } from "@/components/avatar/Avatar";
import { Badges } from "@/components/play/Badges";
import { toTraits } from "@/lib/avatar/traits";
import type { BadgeKey, Ranked } from "@/lib/play/badges";
import { today } from "@/lib/recall/types";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Leaderboard" };

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ group?: string | string[]; by?: string | string[] }> }) {
  const { supabase } = await requireReader();
  const asked = await searchParams;
  const month = asked.by === "month";
  const wanted = z.uuid().safeParse(asked.group).data ?? null;
  const rank = (id: string | null) => supabase.rpc("leaderboard", { this_group: id, whole_month: month });
  const [badges, memberships, first] = await Promise.all([
    supabase.rpc("my_badges"),
    supabase.from("groups").select("id, name").order("created_at", { ascending: false }),
    rank(wanted),
  ]);
  if (badges.error || memberships.error) throw new Error(`Could not load the leaderboard: ${(badges.error ?? memberships.error)!.message}`);
  const groups = memberships.data as { id: string; name: string }[];
  const group = groups.find((g) => g.id === wanted) ?? null;
  // An old link to a group the reader has left shows the people they follow.
  const { data, error } = wanted && !group ? await rank(null) : first;
  if (error) throw new Error(`Could not load the rankings: ${error.message}`);
  const people = (data ?? []) as Ranked[];
  const link = (id: string | null, byMonth: boolean) => {
    const query = new URLSearchParams({ ...(id && { group: id }), ...(byMonth && { by: "month" }) }).toString();
    return query ? `/leaderboard?${query}` : "/leaderboard";
  };

  return (
    <>
      <h1>Leaderboard</h1>
      <nav className="tabs" aria-label="Who to show">
        {[{ id: null, name: "People I follow" }, ...groups].map((g) => (
          <Link key={g.id ?? "follow"} href={link(g.id, month)} aria-current={(group?.id ?? null) === g.id ? "page" : undefined}>{g.name}</Link>
        ))}
      </nav>
      <section className="card stack">
        <div className="row spread">
          <h2>{month ? "This month" : "This week"}</h2>
          <Link href={link(group?.id ?? null, !month)}>{month ? "Show this week" : "Show this month"}</Link>
        </div>
        <ol className="ranking">
          {people.map((p) => (
            <li key={p.id} data-me={p.isMe || undefined}>
              <span className="place">{p.rank}</span>
              <Avatar traits={toTraits(p.avatar)} size={44} />
              <span className="stack tight">
                <strong>{p.name}{p.isMe && " (you)"}</strong>
                {p.streak !== null && p.streak > 0 && <span className="muted small">{p.streak}-day streak</span>}
              </span>
              <strong>{p.xp.toLocaleString("en-IN")} XP</strong>
            </li>
          ))}
        </ol>
        {people.length < 2 && <p className="muted">{group ? "Nobody else has joined yet. Invite people from the group's page." : "Follow people from your reading groups to see them here."} <Link href={group ? `/community/${group.id}` : "/community"}>{group ? "Open the group" : "Open Community"}</Link></p>}
        <p className="muted small">XP comes from quizzes, conversations, cards, recall and games. Reading faster doesn&apos;t earn more.</p>
      </section>
      <section>
        <h2>Your badges</h2>
        <Badges earned={badges.data as Partial<Record<BadgeKey, string>>} today={today()} />
      </section>
    </>
  );
}
