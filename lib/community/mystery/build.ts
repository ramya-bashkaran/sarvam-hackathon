import { keywords } from "@/lib/bee/context";
import { letters, shuffled } from "@/lib/games/puzzles";
import { GAP } from "@/lib/quiz/types";
import type { BuiltMystery, MysteryDifficulty } from "./types";

/** Challenges that need no model. They come straight from the chapter, so they are always real and always solvable. */

const EXTRA_LETTERS = { en: "aeinorstl", ta: "கதபமரலனயவ" };
const TILES_EXTRA: Record<MysteryDifficulty, number> = { easy: 0, medium: 2, hard: 4 };
const WORD_LENGTH: Record<MysteryDifficulty, [number, number]> = { easy: [5, 7], medium: [6, 8], hard: [7, 10] };
const EVENTS: Record<MysteryDifficulty, number> = { easy: 3, medium: 4, hard: 5 };

/** Sentences in reading order. */
export function sentencesOf(paragraphs: string[]): string[] {
  return paragraphs
    .flatMap((p) => p.replace(/\s+/g, " ").trim().split(/(?<=[.!?।])\s+/))
    .map((s) => s.trim())
    .filter(Boolean);
}

const wordsIn = (sentence: string) => sentence.match(/\p{L}[\p{L}\p{M}]*/gu) ?? [];

/** A sentence from the chapter with one word missing, and that word's letters jumbled. */
export function buildWord(paragraphs: string[], difficulty: MysteryDifficulty, random = Math.random): BuiltMystery | null {
  const [min, max] = WORD_LENGTH[difficulty];
  const candidates: { sentence: string; word: string }[] = [];
  for (const sentence of sentencesOf(paragraphs)) {
    if (sentence.length < 40 || sentence.length > 220) continue;
    const words = wordsIn(sentence);
    for (const word of new Set(words)) {
      const size = letters(word).length;
      // A real, plain word: not a name, not a small common word, and only once in the sentence so the gap has one answer.
      if (size < min || size > max || word !== word.toLowerCase() || keywords(word).length === 0) continue;
      if (words.filter((w) => w === word).length !== 1) continue;
      candidates.push({ sentence, word });
    }
  }
  if (candidates.length === 0) return null;

  const { sentence, word } = candidates[Math.floor(random() * candidates.length)];
  const own = letters(word.normalize("NFC").toLowerCase());
  const pool = [...(/\p{Script=Tamil}/u.test(word) ? EXTRA_LETTERS.ta : EXTRA_LETTERS.en)].filter((l) => !own.includes(l));
  const bag = [...own, ...shuffled(pool, random).slice(0, TILES_EXTRA[difficulty])];
  let tiles = shuffled(bag, random);
  for (let tries = 0; tries < 5 && tiles.join("") === own.join(""); tries++) tiles = shuffled(bag, random);

  const first = own[0];
  return {
    type: "word",
    kind: "text",
    prompt: "Unscramble the letters to fill the gap in this sentence from your book.",
    payload: { clue: sentence.replace(new RegExp(`(?<![\\p{L}\\p{M}])${word}(?![\\p{L}\\p{M}])`, "u"), GAP), tiles },
    answer: own.join(""),
    variants: [],
    hints: [`It starts with “${first}”.`, `It starts with “${own.slice(0, 2).join("")}” and ends with “${own.at(-1)}”.`],
  };
}

/** A few moments from the chapter, jumbled. The reader puts them back in reading order. */
export function buildOrdering(paragraphs: string[], difficulty: MysteryDifficulty, random = Math.random): BuiltMystery | null {
  const count = EVENTS[difficulty];
  const seen = new Set<string>();
  const sentences = sentencesOf(paragraphs).filter((s) => {
    if (s.length < 40 || s.length > 200 || seen.has(s)) return false;
    seen.add(s);
    return true;
  });
  if (sentences.length < count * 2) return null;

  // One from each stretch of the chapter, so the moments are well apart and the order is clear.
  const size = sentences.length / count;
  const inOrder = Array.from({ length: count }, (_, i) => {
    const from = Math.floor(i * size);
    const to = Math.max(from + 1, Math.floor((i + 1) * size));
    return sentences[from + Math.floor(random() * (to - from))];
  });

  let items = shuffled(inOrder, random);
  for (let tries = 0; tries < 10 && items.every((s, i) => s === inOrder[i]); tries++) items = shuffled(inOrder, random);
  if (items.every((s, i) => s === inOrder[i])) return null;

  return {
    type: "ordering",
    kind: "order",
    prompt: "Put these moments from your book in the order they happen.",
    payload: { items },
    // For each moment in reading order, where it sits in the jumbled list.
    answer: inOrder.map((s) => items.indexOf(s)).join(","),
    variants: [],
    hints: [`It begins with: “${inOrder[0]}”`, `It ends with: “${inOrder[count - 1]}”`],
  };
}
