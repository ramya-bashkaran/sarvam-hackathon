import { z } from "zod";
import { LANGUAGES, type Language } from "@/lib/languages";

export const MARKS = ["missed", "partly", "clear"] as const;
export type Mark = (typeof MARKS)[number];

export interface MarkedIdea {
  idea: string;
  mark: Mark;
  /** Where the book says it. */
  paragraph: number | null;
}
export interface Explained {
  language: Language;
  said: string;
  ideas: MarkedIdea[];
  /** Two sentences from BookieBee. Empty when it couldn't answer. */
  feedback: string;
}

export const LEAST = 20;
export const MOST = 2000;
export const explainRequest = z.object({
  bookId: z.uuid(),
  chapter: z.int().min(0).max(599),
  language: z.enum(LANGUAGES),
  said: z.string().trim().min(LEAST).max(MOST),
});

/** The levels Sarvam chooses between, lowest first. */
export const LEVELS = [
  "The explanation doesn't mention this idea",
  "The explanation touches on this idea, but an important part is missing or wrong",
  "The explanation gets this idea across correctly, in any words",
];

/** Turns how likely each level is into a mark. When Sarvam isn't sure, the reader gets the benefit of the doubt. */
export function markFrom(chances: Record<string, number> | undefined): Mark {
  if (!chances) return "partly";
  if ((chances["2"] ?? 0) >= 0.5) return "clear";
  if ((chances["0"] ?? 0) >= 0.6) return "missed";
  return "partly";
}

/** The idea BookieBee helps with: the first one missed, else the first one half there. Null when all are clear. */
export const weakest = (ideas: MarkedIdea[]): MarkedIdea | null =>
  ideas.find((i) => i.mark === "missed") ?? ideas.find((i) => i.mark === "partly") ?? null;

const saved = z.object({
  language: z.enum(LANGUAGES), said: z.string(), feedback: z.string(),
  ideas: z.array(z.object({ idea: z.string(), mark: z.enum(MARKS), paragraph: z.number().nullable() })).min(1),
});
/** An attempt read back from the database, or null if it can't be shown. */
export const readExplained = (value: unknown): Explained | null => saved.safeParse(value).data ?? null;
