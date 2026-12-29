import { z } from "zod";
import { detectLanguage } from "@/lib/books/text";
import { LANGUAGES, isLanguage, type Language } from "@/lib/languages";

/** What the panel shows beside the book: another language, or the book's own language written in English letters. */
export const SIDES = [...LANGUAGES, "letters"] as const;
export type Side = (typeof SIDES)[number];
export const SIDE_NAMES: Record<Side, string> = { en: "English", ta: "Tamil", hi: "Hindi", te: "Telugu", kn: "Kannada", letters: "English letters" };

/** What makes sense for a book in this language. The reader's own language comes first. */
export function sidesFor(language: string | undefined, reader: Language = "en"): Side[] {
  if (!isLanguage(language)) return [];
  const others = LANGUAGES.filter((l) => l !== language).sort((a, b) => Number(b === reader) - Number(a === reader));
  return language === "en" ? others : [others[0], "letters", ...others.slice(1)];
}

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
  return into === "letters" ? language !== "en" : language !== into;
}
