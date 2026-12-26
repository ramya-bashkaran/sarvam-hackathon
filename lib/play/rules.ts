import type { PlayState } from "./types";

/** Every number for quizzes, lives, the lock and XP. The lock's 30 minutes is also written in the database. */
export const RULES = {
  maxLives: 3,
  lockMinutes: 15,
  /** A quiz has this many questions at most, and never fewer than the minimum. */
  questionsPerQuiz: 5,
  minQuestionsPerQuiz: 3,
  /** This many wrong answers is a low score. */
  lowScoreWrong: 3,
  skipsPerBook: 3,
  quizXpPerCorrect: 10,
  /** A low score earns this share of the XP. */
  lowScoreXpPercent: 50,
  assessmentQuestions: 10,
  assessmentXpPerCorrect: 20,
  gameXp: 5,
  /** Games that can win a life or XP each day. Kept in `private.daily_limits` as 'game'. */
  gameRewardsPerDay: 6,
  /** The least time, in seconds, a game can honestly take. A faster win is not given a reward. */
  gameMinSeconds: { memory: 10, guess: 4, ladder: 6 },
} as const;

export interface QuizScore {
  correct: number;
  wrong: number;
  total: number;
  low: boolean;
}

export function scoreQuiz(correct: number, total: number): QuizScore {
  const right = Math.max(0, Math.min(correct, total));
  const wrong = total - right;
  return { correct: right, wrong, total, low: wrong >= RULES.lowScoreWrong };
}

/** XP for one attempt. A low score earns less. */
export function quizXp({ correct, low }: Pick<QuizScore, "correct" | "low">): number {
  const full = correct * RULES.quizXpPerCorrect;
  return low ? Math.floor((full * RULES.lowScoreXpPercent) / 100) : full;
}

/** A retake can only add to what the reader already earned from that chapter. */
export const improvement = (best: number, now: number) => Math.max(0, now - best);

export function assessmentXp(correct: number, bestBefore: number): number {
  return improvement(bestBefore, correct) * RULES.assessmentXpPerCorrect;
}

export const secondsLeft = (lockedUntil: number | null, now: number) =>
  lockedUntil === null ? 0 : Math.max(0, Math.ceil((lockedUntil - now) / 1000));

export interface Place {
  bookId: string;
  chapter: number;
}

export type Gate = { open: true } | { open: false; reason: "locked" };

/** While locked, the reader may keep reading the chapter they were in, and nothing else. */
export function gateFor(state: Pick<PlayState, "locked" | "lockedBook" | "lockedChapter">, target: Place): Gate {
  if (!state.locked) return { open: true };
  const here = state.lockedBook === target.bookId && state.lockedChapter === target.chapter;
  return here ? { open: true } : { open: false, reason: "locked" };
}

/** Quizzes are not offered while locked. */
export const canTakeQuiz = (state: Pick<PlayState, "locked">) => !state.locked;

/** Seconds as minutes and seconds, such as 29:05. */
export function formatCountdown(seconds: number): string {
  const left = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}
