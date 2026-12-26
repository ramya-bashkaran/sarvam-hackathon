import { mostlyTamil, plain } from "./text";

/** A word from the book and clues about it, from hardest to easiest. */
export interface Puzzle {
  word: string;
  clues: string[];
}

export const CLUES = 4;

const between = (text: string, least: number, most: number) => text.length >= least && text.length <= most;

/**
 * Checks a puzzle the model wrote. The word is one English word of four to ten letters that the chapter uses.
 * No clue may give the word away. Null when it can't be trusted.
 */
export function tidyPuzzle(raw: { word: string; clues: string[] }, paragraphs: readonly string[]): Puzzle | null {
  const word = raw.word.trim().toLowerCase();
  if (!/^[a-z]{4,10}$/.test(word)) return null;
  const chapter = paragraphs.join(" ");
  if (!mostlyTamil(chapter) && !new RegExp(`\\b${word}`, "i").test(chapter)) return null;

  const clues = raw.clues.map((c) => c.trim()).filter((c) => between(c, 8, 140));
  if (clues.length < CLUES) return null;
  const chosen = clues.slice(0, CLUES);
  if (new Set(chosen.map(plain)).size !== CLUES) return null;
  if (chosen.some((c) => plain(c).includes(word))) return null;
  return { word, clues: chosen };
}

export const sameWord = (guess: string, word: string) => guess.trim().toLowerCase() === word;
