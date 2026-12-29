import { z } from "zod";
import { LANGUAGES } from "@/lib/languages";

export const ACTIONS = ["ask", "explain", "simplify", "summarise", "translate"] as const;
export type BeeAction = (typeof ACTIONS)[number];

export const MAX_QUOTE = 2000;
export const MAX_QUESTION = 1000;

export const beeRequest = z
  .object({
    bookId: z.uuid(),
    chapter: z.int().min(0).max(599),
    paragraph: z.int().min(0).max(19999).default(0),
    action: z.enum(ACTIONS),
    question: z.string().trim().max(MAX_QUESTION).default(""),
    quote: z.string().trim().max(MAX_QUOTE).default(""),
    language: z.enum(LANGUAGES).default("en"),
    wholeBook: z.boolean().default(false),
    /** Takes longer over the answer. */
    think: z.boolean().default(false),
  })
  .refine((r) => (r.action === "ask" ? r.question : r.action === "summarise" || r.quote), "Nothing to answer");
export type BeeRequest = z.infer<typeof beeRequest>;

/** A passage BookieBee was shown. `label` is the number it uses to link back. */
export interface Source {
  label: number;
  chapter: number;
  paragraph: number;
}

/** One line of the streamed answer. */
export type BeeEvent =
  | { type: "sources"; sources: Source[] }
  | { type: "text"; text: string }
  /** BookieBee is searching the book again, so anything written so far is dropped. */
  | { type: "looking" }
  | { type: "done"; cut: boolean; partial: boolean }
  | { type: "error"; message: string };

export interface BeeMessage {
  id: number;
  role: "reader" | "bee";
  action: BeeAction;
  content: string;
  quote: string;
  sources: Source[];
}

const sourceList = z.array(z.object({ label: z.number(), chapter: z.number(), paragraph: z.number() })).catch([]);
export const readSources = (value: unknown): Source[] => sourceList.parse(value);

export type AnswerPart = { text: string } | { source: Source };

const MAX_LINKS_TOGETHER = 3;

/** Turns "[3]" into a link, and drops any number that isn't a real passage. A long row of links helps nobody, so it is cut short. */
export function answerParts(text: string, sources: Source[]): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let last = 0;
  let together: number[] = [];
  const add = (piece: string) => {
    if (!piece) return;
    parts.push({ text: piece.replace(/\*\*|^#+\s/gm, "") });
    if (piece.trim()) together = [];
  };
  for (const match of text.matchAll(/\s*\[(\d+(?:\s*,\s*\d+)*)\]/g)) {
    add(text.slice(last, match.index));
    for (const label of match[1].split(",").map(Number)) {
      const source = sources.find((s) => s.label === label);
      if (!source || together.includes(label) || together.length >= MAX_LINKS_TOGETHER) continue;
      together.push(label);
      parts.push({ source });
    }
    last = match.index + match[0].length;
  }
  // Hold back a half-written link while the answer is still arriving.
  add(text.slice(last).replace(/\s*\[[\d,\s]*$/, ""));
  return parts;
}

/** Keeps only the passages an answer really used. */
export function usedSources(text: string, sources: Source[]): Source[] {
  const used = new Set(answerParts(text, sources).flatMap((p) => ("source" in p ? [p.source.label] : [])));
  return sources.filter((s) => used.has(s.label));
}
