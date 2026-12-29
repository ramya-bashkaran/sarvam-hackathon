import type { Card } from "@/lib/cards/types";
import type { Language } from "@/lib/languages";

/** A situation, and the cards to choose from. Which one is right stays in the database until the reader answers. */
export interface Recall {
  id: string;
  language: Language;
  situation: string;
  options: string[];
}
export interface Recalled {
  correct: boolean;
  answer: number;
  why: string;
  cardId: string;
  xp: number;
  /** The day it comes back, or null once it is learnt. */
  due: string | null;
}
export interface WordReview {
  id: string;
  word: string;
  meaning: string;
  clue: string;
  language: Language;
}
export type RecallCard = Pick<Card, "id" | "name" | "idea" | "use_when" | "fails_when" | "my_example" | "language">;

export const MAX_REPLY = 600;
export const WORD_COLUMNS = "id, word, meaning, clue, language";

/** Today in India, as the database counts days. */
export const today = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

/** "tomorrow", "in 7 days", or null once it is learnt. */
export function comesBack(due: string | null, from = today()): string | null {
  if (!due) return null;
  const days = Math.round((Date.parse(due) - Date.parse(from)) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}
