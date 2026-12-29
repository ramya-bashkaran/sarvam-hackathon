import { z } from "zod";
import { LANGUAGES } from "@/lib/languages";

/** Mirrors the scoring functions in the competitions migration. Change both together. */
export const COMPETITION_TYPES = ["individual", "club", "quiz_battle", "weekly_league", "marathon", "mystery_tournament"] as const;
export type CompetitionType = (typeof COMPETITION_TYPES)[number];
export type EventKind = "chapter" | "quiz" | "mystery" | "room" | "battle";
export type Scoring = Partial<Record<"chapter" | "quiz" | "mystery" | "room" | "battle" | "speed", number>>;

export const TYPE_LABELS: Record<CompetitionType, string> = {
  individual: "Individual",
  club: "Club vs club",
  quiz_battle: "Quiz battle",
  weekly_league: "Weekly league",
  marathon: "Reading marathon",
  mystery_tournament: "Mystery tournament",
};

export const TYPE_ABOUT: Record<CompetitionType, string> = {
  individual: "Everyone for themselves. Chapters, quizzes, mysteries and reading rooms all count.",
  club: "Clubs compete. A club's score is the sum of its members' points.",
  quiz_battle: "Everyone answers the same quiz about one chapter. Quicker right answers earn more.",
  weekly_league: "A whole week, Monday to Monday. It starts on its own when the week does.",
  marathon: "Only chapters you finish count.",
  mystery_tournament: "Only solved daily mysteries count.",
};

export const GENRES = ["general", "scifi", "fantasy", "romance", "horror", "children", "study", "mystery", "history"] as const;
export type Genre = (typeof GENRES)[number];

const KEYS: Record<CompetitionType, (keyof Scoring)[]> = {
  individual: ["chapter", "quiz", "mystery", "room"],
  club: ["chapter", "quiz", "mystery", "room"],
  weekly_league: ["chapter", "quiz", "mystery", "room"],
  marathon: ["chapter"],
  mystery_tournament: ["mystery"],
  quiz_battle: ["battle", "speed"],
};

const DEFAULTS: Record<CompetitionType, Scoring> = {
  individual: { chapter: 10, quiz: 20, mystery: 30, room: 25 },
  club: { chapter: 10, quiz: 20, mystery: 30, room: 25 },
  weekly_league: { chapter: 10, quiz: 20, mystery: 30, room: 25 },
  marathon: { chapter: 10 },
  mystery_tournament: { mystery: 50 },
  quiz_battle: { battle: 100, speed: 50 },
};

export const scoringKeys = (type: CompetitionType) => KEYS[type];
export const defaultScoring = (type: CompetitionType): Scoring => ({ ...DEFAULTS[type] });

/** Keeps only the points that fit the type, as whole numbers from 0 to 200. */
export function cleanScoring(type: CompetitionType, wanted?: Scoring | null): Scoring {
  const source = wanted ?? DEFAULTS[type];
  const out: Scoring = {};
  for (const key of KEYS[type]) {
    const value = source[key];
    if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 200) out[key] = value;
  }
  return out;
}

/** True when at least one kind of event is worth something. */
export function scoringWorks(scoring: Scoring): boolean {
  return Object.entries(scoring).some(([key, value]) => key !== "speed" && (value ?? 0) > 0);
}

export function eventPoints(scoring: Scoring, kind: EventKind): number {
  return scoring[kind] ?? 0;
}

export const BATTLE_BONUS_MS = 20_000;
export const BATTLE_LIMIT_MS = 30_000;

/** A right answer earns the base plus a bonus that shrinks to nothing over 20 seconds. Wrong or late earns nothing. */
export function battlePoints(scoring: Scoring, correct: boolean, ms: number): number {
  if (!correct || ms > BATTLE_LIMIT_MS) return 0;
  const bonus = ((scoring.speed ?? 0) * Math.max(0, BATTLE_BONUS_MS - Math.max(ms, 0))) / BATTLE_BONUS_MS;
  return (scoring.battle ?? 0) + Math.round(bonus);
}

/** The most one reader can earn from each kind of event per day in one competition. */
export const DAILY_CAPS: Partial<Record<EventKind, number>> = { chapter: 20, quiz: 5, mystery: 1, room: 4 };
export const CHAPTER_GAP_SECONDS = 60;

export interface Entry {
  id: string;
  points: number;
  /** When the last point was earned. Earlier is shown first among equals. */
  lastAt: string | null;
}

/** Standard competition ranking: ties share a rank and the next one skips (1, 1, 3). */
export function rankEntries<T extends Entry>(entries: T[]): (T & { rank: number })[] {
  const sorted = [...entries].sort((a, b) => b.points - a.points || (a.lastAt ?? "9").localeCompare(b.lastAt ?? "9") || a.id.localeCompare(b.id));
  return sorted.map((entry) => ({ ...entry, rank: 1 + sorted.filter((other) => other.points > entry.points).length }));
}

/** What the winners of a finished competition earn each: first, the podium, the rest. Nothing for scoring nothing or for a field of one. */
export function rewardFor(rank: number, points: number, entrants: number): { xp: number; points: number } {
  if (entrants < 2 || points <= 0) return { xp: 0, points: 0 };
  if (rank === 1) return { xp: 150, points: 75 };
  if (rank <= 3) return { xp: 80, points: 40 };
  return { xp: 20, points: 10 };
}

const scoringShape = z.object({
  chapter: z.int().min(0).max(200).optional(),
  quiz: z.int().min(0).max(200).optional(),
  mystery: z.int().min(0).max(200).optional(),
  room: z.int().min(0).max(200).optional(),
  battle: z.int().min(0).max(200).optional(),
  speed: z.int().min(0).max(200).optional(),
});

export const createCompetition = z.object({
  title: z.string().trim().min(3).max(80),
  about: z.string().trim().max(400).default(""),
  type: z.enum(COMPETITION_TYPES),
  visibility: z.enum(["public", "private"]).default("public"),
  genre: z.enum(GENRES).default("general"),
  startsAt: z.iso.datetime().optional(),
  endsAt: z.iso.datetime(),
  scoring: scoringShape.optional(),
  /** The club that enters a club competition. */
  groupId: z.uuid().optional(),
  /** A quiz battle is about one chapter of a book in the creator's library. */
  bookId: z.uuid().optional(),
  chapter: z.int().min(0).max(599).optional(),
  language: z.enum(LANGUAGES).default("en"),
});
export type CreateCompetition = z.infer<typeof createCompetition>;

export type Phase = "upcoming" | "live" | "ended";

export interface CompetitionCard {
  id: string;
  title: string;
  type: CompetitionType;
  genre: Genre;
  visibility: "public" | "private";
  startsAt: string;
  endsAt: string;
  status: "open" | "finished";
  phase: Phase;
  members: number;
  teams: number;
  joined: boolean;
  ownerName: string | null;
  myRank: number | null;
}

export interface Leader {
  userId: string;
  name: string;
  points: number;
  events: number;
  rank: number;
  isMe: boolean;
  clubName: string | null;
}

export interface TeamRow {
  groupId: string;
  name: string;
  points: number;
  rank: number;
  members: number;
}

export interface CompetitionResult {
  rank: number;
  name: string;
  isClub: boolean;
  points: number;
  xp: number;
  rewardPoints: number;
}

export interface CompetitionView extends Omit<CompetitionCard, "teams"> {
  about: string;
  scoring: Scoring;
  isOwner: boolean;
  myGroupId: string | null;
  disqualified: boolean;
  canJoin: boolean;
  invited: boolean;
  channelId: string | null;
  battle: { total: number; answered: number } | null;
  teams: TeamRow[];
  leaders: Leader[];
  results: CompetitionResult[];
  flags: { userId: string; name: string; reason: "daily_cap" | "too_fast"; day: string }[];
}

export interface Invite {
  id: string;
  competitionId: string;
  title: string;
  type: CompetitionType;
  endsAt: string;
  createdAt: string;
  inviterName: string | null;
  myClubs: { id: string; name: string }[];
}

export interface BattleQuestion {
  done: false;
  idx: number;
  total: number;
  question: { type: "choice" | "truth" | "blank"; question: string; options: string[] };
  elapsedMs: number;
  limitMs: number;
}
export type BattleNext = BattleQuestion | { done: true; total: number; answered: number };
export interface BattleAnswered {
  correct: boolean;
  answer: number;
  why: string;
  points: number;
  timeMs: number;
  done: boolean;
  answered: number;
  total: number;
}

const MESSAGES: Record<string, string> = {
  competition_closed: "This competition is over.",
  competition_full: "This competition is full.",
  competition_not_found: "We couldn't find that competition.",
  not_in_club: "Pick a club you belong to.",
  club_not_entered: "Only a club admin can enter a club.",
  too_many_teams: "This competition already has eight clubs.",
  too_many_competitions: "You can run five competitions at a time. Wait for one to finish.",
  bad_dates: "Pick dates at least an hour apart, no more than 31 days long.",
  bad_scoring: "Give at least one kind of reading a few points.",
  bad_competition: "Something in the form isn't right. Check it and try again.",
  not_allowed: "You can't do that here.",
  private_book: "A battle about your own book has to be private. Pick one of our ready books to play with everyone.",
  read_first: "Read up to this chapter first, so the questions don't spoil it.",
  battle_closed: "This battle isn't open right now.",
  question_not_open: "That question isn't open any more.",
  invite_not_found: "That invitation isn't there any more.",
};

/** A short, kind reason for a database error. Nothing technical reaches the reader. */
export function competitionMessage(error: unknown): string {
  const text = (error as { message?: string } | null)?.message ?? "";
  return MESSAGES[text] ?? "Something went wrong. Try again.";
}
