import { z } from "zod";
import { LANGUAGES, type Language } from "@/lib/languages";

export type QuestionType = "choice" | "truth" | "blank";
export interface Question {
  type: QuestionType;
  /** A "blank" question holds one gap, written as ____. */
  question: string;
  options: string[];
}
/** Stays on the server until the question is answered. */
export interface Key {
  answer: number;
  why: string;
  paragraph: number;
}
export interface Answered {
  question: number;
  choice: number;
  answer: number;
  correct: boolean;
  why: string;
  paragraph: number | null;
}
export interface Quiz {
  id: string;
  language: Language;
  difficulty: Difficulty;
  questions: Question[];
  answers: Answered[];
}
/** What the database says after each answer. */
export type Marked = { status: "no_lives"; lives: 0 } | (Answered & { status: "answered"; lives: number; xp: number; finished: boolean });

export type Difficulty = 1 | 2 | 3;
export const DIFFICULTY: Record<Difficulty, string> = { 1: "Gentle", 2: "Steady", 3: "Challenging" };
export const GAP = "____";

export const quizRequest = z.object({
  bookId: z.uuid(), chapter: z.int().min(0).max(599), language: z.enum(LANGUAGES),
  /** Asks for new questions, after finishing the last ones. */
  fresh: z.boolean().default(false),
});

/** The next quiz follows the last few: harder after good scores, gentler after hard ones. */
export function nextDifficulty(level: "beginner" | "experienced", recent: { difficulty: Difficulty; share: number }[]): Difficulty {
  if (!recent.length) return level === "beginner" ? 1 : 2;
  const last = recent.slice(0, 3);
  const average = last.reduce((sum, q) => sum + q.share, 0) / last.length;
  const step = average >= 0.8 ? 1 : average < 0.5 ? -1 : 0;
  return Math.min(3, Math.max(1, recent[0].difficulty + step)) as Difficulty;
}
