import { letters } from "@/lib/games/puzzles";
import type { ChapterWord } from "@/lib/games/types";
import { isIndian } from "@/lib/languages";

const tidy = (text: string, max: number) => text.replace(/\s*\[[\d,\s]+\]/g, "").replace(/[*#_`"“”]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
export const MIN_WORDS = 6;
const MAX_WORDS = 8;

/** Keeps words that really are in the chapter and whose help doesn't give them away. Null when too few are left. */
export function checkWords(raw: { word: string; meaning: string; clue: string }[], paragraphs: string[]): ChapterWord[] | null {
  const texts = paragraphs.map((p) => p.normalize("NFC").toLowerCase());
  const found: ChapterWord[] = [];
  for (const item of raw) {
    const word = tidy(item.word, 40).normalize("NFC").toLowerCase().replace(/[.,;:!?]+$/, "");
    const meaning = tidy(item.meaning, 200);
    const clue = tidy(item.clue, 300);
    const size = letters(word).length;
    // Letters only: a phrase or a hyphen can't be spelt with tiles.
    if (!/^[\p{L}\p{M}]+$/u.test(word) || size < (isIndian(word) ? 2 : 3) || size > 12 || meaning.length < 3 || meaning.length > 80 || clue.length < 5 || clue.length > 180) continue;
    const whole = new RegExp(`(?<![\\p{L}\\p{M}])${word}(?![\\p{L}\\p{M}])`, "u");
    const paragraph = texts.findIndex((t) => whole.test(t));
    const stem = word.slice(0, Math.max(4, word.length - 2));
    if (paragraph < 0 || [meaning, clue].some((t) => t.toLowerCase().includes(stem))) continue;
    if (found.some((f) => f.word === word || f.meaning === meaning)) continue;
    found.push({ word, meaning, clue, paragraph });
  }
  return found.length >= MIN_WORDS ? found.slice(0, MAX_WORDS) : null;
}
