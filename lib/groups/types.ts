import { isExtra } from "@/lib/books/extras";
import type { ThemeKey } from "@/lib/themes";
import type { Language } from "@/lib/languages";

export interface Group {
  id: string;
  name: string;
  about: string;
  isPublic: boolean;
  /** Set when the group reads a ready book. Otherwise each member links their own copy. */
  bookId: string | null;
  title: string;
  author: string;
  genre: ThemeKey;
  chapterCount: number;
  startsOn: string;
  targetDate: string;
  members: number;
  isMember: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  myBookId: string | null;
  /** The furthest chapter this reader has reached, or -1. */
  reach: number;
}
export interface Person {
  id: string;
  name: string;
  avatar: unknown;
  bio: string;
  reach: number;
  isMe: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  canFollow: boolean;
  following: boolean;
}
export interface Reported {
  id: number;
  chapter: number;
  body: string;
  name: string;
  reports: number;
}
/** Everything after `Group` is there for members only. */
export type GroupHome = Group & { inviteCode?: string; people?: Person[]; posts?: Record<string, number>; reported?: Reported[] };

export interface SharedCard {
  name: string;
  idea: string;
  useWhen: string;
  failsWhen: string;
  language: Language;
}
export interface Post {
  id: number;
  body: string;
  card: SharedCard | null;
  at: string;
  editedAt: string | null;
  name: string;
  avatar: unknown;
  isMine: boolean;
  reactions: { emoji: string; count: number; mine: boolean }[];
}

export const MAX_POST = 1000;

/** The group's chapters. Titles come from the reader's own copy, and only when it is split the same way. */
export function groupChapters(count: number, titles: string[] | null): { position: number; title: string }[] {
  const same = titles?.length === count ? titles : null;
  return Array.from({ length: count }, (_, position) => ({ position, title: same ? same[position] : `Part ${position + 1}` })).filter((c) => !isExtra(c.title));
}

const DAY = 86_400_000;
export const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
export const niceDate = (day: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(day));

/** Up to four steps from the first day to the target date, spread evenly over the chapters. */
export function milestones(chapters: number[], startsOn: string, targetDate: string): { chapter: number; by: string }[] {
  const days = Math.max(0, Math.round((Date.parse(targetDate) - Date.parse(startsOn)) / DAY));
  const steps = Math.min(4, chapters.length, Math.max(1, days));
  return Array.from({ length: steps }, (_, i) => ({
    chapter: chapters[Math.ceil(((i + 1) * chapters.length) / steps) - 1],
    by: addDays(startsOn, Math.ceil(((i + 1) * days) / steps)),
  }));
}
