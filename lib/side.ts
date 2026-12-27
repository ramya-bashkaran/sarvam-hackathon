import { z } from "zod";
import { detectLanguage } from "@/lib/books/text";

/** What the panel shows beside the book: Tamil, English, or Tamil written in English letters. */
export const SIDES = ["ta", "en", "letters"] as const;
export type Side = (typeof SIDES)[number];
export const SIDE_NAMES: Record<Side, string> = { ta: "Tamil", en: "English", letters: "English letters" };

/** What makes sense for a book in this language. */
export const sidesFor = (language: string | undefined): Side[] => (language === "ta" ? ["en", "letters"] : language === "en" ? ["ta"] : []);

export const MOST_LINES = 12;
export const sideRequest = z.object({
  bookId: z.uuid(),
  chapter: z.int().min(0).max(599),
  into: z.enum(SIDES),
  paragraphs: z.array(z.int().min(0).max(100_000)).min(1).max(MOST_LINES),
});

export interface SideLine {
  paragraph: number;
  text: string;
}
export interface SideAnswer {
  lines: SideLine[];
  /** Why some lines are missing, when they are. */
  message?: string;
}

/** Whether a paragraph needs Sarvam. A line of stars, or one already in that language, is shown as it is. */
export function needsWork(text: string, into: Side): boolean {
  const language = detectLanguage(text);
  if (language === "other") return /\p{L}/u.test(text);
  return into === "letters" ? language === "ta" : language !== into;
}
