import { z } from "zod";

export type QuestionKind = "what_happened" | "who_said" | "true_false";

/** What the browser gets. The right answer is never part of it. */
export interface QuizQuestion {
  kind: QuestionKind;
  prompt: string;
  /** The line to attribute, for "who said this". Empty otherwise. */
  quote: string;
  options: string[];
}

export interface Quiz {
  id: string;
  language: "en" | "ta";
  questions: QuizQuestion[];
}

/** A quiz that is ready to take, and how many times this chapter's quiz has been tried. */
export interface QuizOffer extends Quiz {
  attempts: number;
}

export interface QuizResult {
  correct: number;
  wrong: number;
  total: number;
  low: boolean;
  /** For each question, whether the reader got it right. The answers themselves stay on the server. */
  right: boolean[];
  /** XP this attempt added to what the reader already had from the chapter. */
  xpAdded: number;
  firstAttempt: boolean;
  lives: number;
  locked: boolean;
  secondsLeft: number;
}

export const quizRequest = z.object({ bookId: z.uuid(), chapter: z.int().min(0).max(599), language: z.enum(["en", "ta"]) });
export const answerRequest = z.object({ quizId: z.uuid(), answers: z.array(z.int().min(0).max(4)).min(3).max(5) });
export const skipRequest = z.object({ bookId: z.uuid(), chapter: z.int().min(0).max(599) });
