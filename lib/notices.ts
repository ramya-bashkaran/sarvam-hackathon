import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlayStatus } from "@/lib/play/types";
import { today } from "@/lib/recall/types";

export interface Notice {
  /** Changes when there is something new to say, so the bell knows what the reader has seen. */
  key: string;
  kind: "cards" | "streak" | "group";
  text: string;
  href: string;
}

export interface NoticeFacts {
  day: string;
  due: number;
  streak: number;
  activeToday: boolean;
  /** Posts by other members, newest first, in chapters this reader has reached. */
  posts: { id: number; group: string; name: string }[];
}

/** What the bell has to say. Every line is true right now, and an empty list means there is nothing to say. */
export function noticesFrom({ day, due, streak, activeToday, posts }: NoticeFacts): Notice[] {
  const list: Notice[] = [];
  if (streak > 0 && !activeToday) {
    list.push({ key: `streak:${day}`, kind: "streak", text: `Read for a few minutes today to keep your ${streak}-day streak.`, href: "/home" });
  }
  if (due > 0) {
    list.push({ key: `cards:${day}`, kind: "cards", text: `${due} ${due === 1 ? "card is" : "cards are"} ready to practise.`, href: "/practise" });
  }
  const groups = new Map<string, { name: string; count: number; newest: number }>();
  for (const { id, group, name } of posts) {
    const seen = groups.get(group);
    if (seen) seen.count += 1;
    else groups.set(group, { name, count: 1, newest: id });
  }
  for (const [group, { name, count, newest }] of groups) {
    list.push({ key: `group:${newest}`, kind: "group", text: `${count === 1 ? "A new post" : `${count} new posts`} in ${name}.`, href: `/community/${group}` });
  }
  return list;
}

const RECENT = 7 * 86_400_000;

/** Reads the facts as this reader. The database hides posts from chapters they haven't reached. */
export async function loadNotices(supabase: SupabaseClient): Promise<Notice[]> {
  const { data: session } = await supabase.auth.getSession();
  const reader = session.session?.user.id;
  if (!reader) return [];
  const [reviews, play, posts] = await Promise.all([
    supabase.from("reviews").select("id", { count: "exact", head: true }).lte("due", today()),
    supabase.rpc("play_status"),
    supabase.from("group_posts").select("id, group_id, groups(name)").neq("user_id", reader)
      .gte("created_at", new Date(Date.now() - RECENT).toISOString()).order("id", { ascending: false }).limit(50),
  ]);
  const status = play.data as PlayStatus | null;
  return noticesFrom({
    day: today(),
    due: reviews.count ?? 0,
    streak: status?.streak ?? 0,
    activeToday: status?.activeToday ?? true,
    posts: ((posts.data ?? []) as unknown as { id: number; group_id: string; groups: { name: string } | null }[])
      .map((p) => ({ id: p.id, group: p.group_id, name: p.groups?.name ?? "your group" })),
  });
}
