import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlayStatus } from "@/lib/play/types";
import { today } from "@/lib/recall/types";

export interface Notice {
  /** Changes when there is something new to say, so the bell knows what the reader has seen. */
  key: string;
  kind: "cards" | "streak" | "group" | "chat" | "member";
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
  /** Chats with messages from others that this reader has not seen yet. `group` is set for a club chat. */
  chats: { channel: string; group: string | null; name: string; unread: number }[];
  /** People who recently joined groups this reader runs, newest first. */
  joins: { group: string; groupName: string; name: string; at: string }[];
}

/** What the bell has to say. Every line is true right now, and an empty list means there is nothing to say. */
export function noticesFrom({ day, due, streak, activeToday, posts, chats, joins }: NoticeFacts): Notice[] {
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
  for (const { channel, group, name, unread } of chats) {
    const count = unread > 98 ? "99+" : String(unread);
    list.push({ key: `chat:${channel}:${unread}`, kind: "chat", text: `${count} new ${unread === 1 ? "message" : "messages"} in ${name}.`, href: group ? `/community/${group}` : "/community/chat" });
  }
  const joined = new Map<string, { groupName: string; names: string[]; newest: string }>();
  for (const { group, groupName, name, at } of joins) {
    const seen = joined.get(group);
    if (seen) seen.names.push(name);
    else joined.set(group, { groupName, names: [name], newest: at });
  }
  for (const [group, { groupName, names, newest }] of joined) {
    const text = names.length === 1 ? `${names[0]} joined ${groupName}.` : `${names.length} new members joined ${groupName}.`;
    list.push({ key: `member:${group}:${newest}`, kind: "member", text, href: `/community/${group}` });
  }
  return list;
}

const RECENT = 7 * 86_400_000;

/** Reads the facts as this reader. The database hides posts from chapters they haven't reached. */
export async function loadNotices(supabase: SupabaseClient): Promise<Notice[]> {
  const { data: session } = await supabase.auth.getSession();
  const reader = session.session?.user.id;
  if (!reader) return [];
  const [reviews, play, posts, unread, newcomers] = await Promise.all([
    supabase.from("reviews").select("id", { count: "exact", head: true }).lte("due", today()),
    supabase.rpc("play_status"),
    supabase.from("group_posts").select("id, group_id, groups(name)").neq("user_id", reader)
      .gte("created_at", new Date(Date.now() - RECENT).toISOString()).order("id", { ascending: false }).limit(50),
    supabase.rpc("unread_chats"),
    supabase.rpc("new_members"),
  ]);
  const waiting = (unread.data ?? []) as { channelId: string; kind: string; groupId: string | null; unread: number }[];
  const groupIds = waiting.flatMap((c) => (c.groupId ? [c.groupId] : []));
  const names = new Map<string, string>();
  if (groupIds.length > 0) {
    const { data } = await supabase.from("groups").select("id, name").in("id", groupIds);
    for (const g of (data ?? []) as { id: string; name: string }[]) names.set(g.id, g.name);
  }
  const status = play.data as PlayStatus | null;
  return noticesFrom({
    day: today(),
    due: reviews.count ?? 0,
    streak: status?.streak ?? 0,
    activeToday: status?.activeToday ?? true,
    posts: ((posts.data ?? []) as unknown as { id: number; group_id: string; groups: { name: string } | null }[])
      .map((p) => ({ id: p.id, group: p.group_id, name: p.groups?.name ?? "your group" })),
    chats: waiting.map((c) => ({
      channel: c.channelId,
      group: c.groupId,
      name: c.groupId ? (names.get(c.groupId) ?? "your group") : c.kind === "dm" ? "a private chat" : "a book chat",
      unread: c.unread,
    })),
    joins: ((newcomers.data ?? []) as { groupId: string; groupName: string; name: string; joinedAt: string }[])
      .map((j) => ({ group: j.groupId, groupName: j.groupName, name: j.name, at: j.joinedAt })),
  });
}
