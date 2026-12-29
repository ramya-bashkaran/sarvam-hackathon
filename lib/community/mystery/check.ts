import { keywords } from "@/lib/bee/context";
import { compact } from "@/lib/books/words";
import { shuffled } from "@/lib/games/puzzles";
import { KIND_FOR, type BuiltMystery, type MysteryType } from "./types";
import { isIndian } from "@/lib/languages";

/** What a model writes for a character, clue, riddle or prediction challenge. Every field is always present. */
export interface RawMystery {
  question: string;
  clues: string[];
  answer: string;
  variants: string[];
  options: string[];
  hints: string[];
}

export type WrittenType = "character" | "clue" | "riddle" | "prediction";
export const WRITTEN_TYPES: WrittenType[] = ["character", "clue", "riddle", "prediction"];
export const isWritten = (type: MysteryType): type is WrittenType => (WRITTEN_TYPES as string[]).includes(type);

const tidy = (text: string, max: number) => text.replace(/[*#`]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

/** Whether the text gives the answer away. Very short answers can't be checked this way. */
function leaks(text: string, answer: string): boolean {
  const a = compact(answer);
  return a.length >= 3 && compact(text).includes(a);
}

/** Whether the text shares at least one telling word with the chapter, so it is really about it. */
function grounded(text: string, chapter: string): boolean {
  const body = chapter.normalize("NFC").toLowerCase();
  const words = new Set(body.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) ?? []);
  // Words in Indian languages are cut short for searching, so they are looked for inside words.
  return keywords(text).some((word) => (isIndian(word) ? body.includes(word) : words.has(word)));
}

/**
 * Checks what a model wrote against the chapter it was given. Anything doubtful is dropped, because a wrong
 * answer key wastes the reader's one challenge of the day.
 */
export function checkMystery(type: WrittenType, raw: RawMystery, chapter: string, random = Math.random): BuiltMystery | null {
  const question = tidy(raw.question, 400);
  const clues = raw.clues.map((c) => tidy(c, 240)).filter(Boolean);
  const hints = raw.hints.map((h) => tidy(h, 200)).filter(Boolean);
  const answer = tidy(raw.answer, 80);

  if (type === "prediction") {
    if (question.length < 20 || !grounded(question, chapter)) return null;
    return { type, kind: KIND_FOR[type], prompt: question, payload: {}, answer: "", variants: [], hints: [] };
  }

  // The answer must be in the book, and nothing the reader sees may say it.
  if (compact(answer).length < 2 || !compact(chapter).includes(compact(answer))) return null;
  if (hints.length < 2 || hints.slice(0, 2).some((h) => leaks(h, answer))) return null;
  if (leaks(question, answer) || clues.some((c) => leaks(c, answer))) return null;
  if (!grounded(`${question} ${clues.join(" ")} ${hints.join(" ")}`, chapter)) return null;

  const variants = [...new Set(raw.variants.map((v) => tidy(v, 80)).filter((v) => compact(v).length >= 2 && compact(v) !== compact(answer)))].slice(0, 5);
  const base = { type, kind: KIND_FOR[type], answer, variants, hints: hints.slice(0, 2) };

  if (type === "character") {
    const options: string[] = [];
    for (const option of raw.options.map((o) => tidy(o, 80)).filter(Boolean)) {
      if (!options.some((o) => compact(o) === compact(option))) options.push(option);
    }
    const right = options.findIndex((o) => compact(o) === compact(answer));
    // Every option is a name from this chapter, so none is made up.
    if (question.length < 30 || options.length !== 4 || right < 0 || options.some((o) => !compact(chapter).includes(compact(o)))) return null;
    return { ...base, answer: options[right], prompt: question, payload: { options: shuffled(options, random) } };
  }

  if (type === "clue") {
    if (clues.length !== 3 || clues.some((c) => c.length < 8) || question.length < 8) return null;
    return { ...base, prompt: question, payload: { clues } };
  }

  if (question.length < 20) return null;
  return { ...base, prompt: question, payload: {} };
}

export function parseVector(text: string): number[] {
  return text.replace(/[[\]\s]/g, "").split(",").filter(Boolean).map(Number);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/** How alike two texts are by their telling words, from 0 to 1. Used when meaning can't be compared. */
export function wordOverlap(a: string, b: string): number {
  const left = new Set(keywords(a));
  const right = new Set(keywords(b));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / (left.size + right.size - shared);
}

export const TOO_SIMILAR = 0.88;
export const TOO_MANY_SHARED_WORDS = 0.6;
