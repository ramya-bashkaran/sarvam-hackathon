import { addDays } from "@/lib/groups/types";

/** One day in `reader_days`. */
export interface Day { day: string; seconds: number; active: boolean; xp: number }

const DAY = 86_400_000;
/** The Monday of a day's week, as in the leaderboard. */
export const monday = (day: string) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

/** Days in a row up to one day, by the same rule as `private.streak`: one missed day a week is forgiven. */
function streakUpTo(last: string, active: Set<string>): number {
  let day = active.has(last) ? last : addDays(last, -1);
  let missed: string | null = null;
  for (let days = 0; ; day = addDays(day, -1)) {
    if (active.has(day)) days++;
    else if ((!missed || (Date.parse(missed) - Date.parse(day)) / DAY >= 7) && active.has(addDays(day, -1))) missed = day;
    else return days;
  }
}

export const longestStreak = (days: Day[]) => {
  const active = new Set(days.filter((d) => d.active).map((d) => d.day));
  return Math.max(0, ...[...active].map((day) => streakUpTo(day, active)));
};

/** Every day from the first to the last, with empty days filled in. */
export function fill(days: Day[], from: string, to: string): Day[] {
  const known = new Map(days.map((d) => [d.day, d]));
  const all: Day[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) all.push(known.get(day) ?? { day, seconds: 0, active: false, xp: 0 });
  return all;
}

export const minutes = (days: Day[]) => Math.round(days.reduce((sum, d) => sum + d.seconds, 0) / 60);

/** This week so far, against the same days of last week, so a Tuesday isn't compared with a whole week. */
export function thisWeek(days: Day[], today: string) {
  const start = monday(today);
  const now = fill(days, start, today);
  const before = fill(days, addDays(start, -7), addDays(today, -7));
  return { start, minutes: minutes(now), before: minutes(before), active: now.filter((d) => d.active).length, xp: now.reduce((sum, d) => sum + d.xp, 0) };
}

export interface Tally { label: string; right: number; asked: number }
const KINDS: Record<string, string> = { choice: "Choosing the best answer", truth: "True or false", blank: "Filling in the word" };
/** Fewer answers than this say too little. */
export const ENOUGH = 5;

/** What the reader gets right most, by question type and by book. */
export function strengths(answers: { correct: boolean; type: string; book: string }[]): { kinds: Tally[]; books: Tally[] } {
  const count = (key: (a: (typeof answers)[number]) => string) => {
    const all = new Map<string, Tally>();
    for (const a of answers) {
      const label = key(a);
      const t = all.get(label) ?? { label, right: 0, asked: 0 };
      all.set(label, { label, right: t.right + Number(a.correct), asked: t.asked + 1 });
    }
    return [...all.values()].filter((t) => t.asked >= ENOUGH).sort((a, b) => b.right / b.asked - a.right / a.asked || b.asked - a.asked);
  };
  return { kinds: count((a) => KINDS[a.type] ?? "Other questions"), books: count((a) => a.book).slice(0, 5) };
}
