import type { ChapterWord, GuessPuzzle, MatchPuzzle } from "./types";
import { EXTRA_LETTERS, lettersOf } from "@/lib/languages";

export function shuffled<T>(items: T[], random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Letters as a reader sees them. In Tamil, "கா" is one letter. */
export const letters = (word: string) => [...new Intl.Segmenter("ta", { granularity: "grapheme" }).segment(word.normalize("NFC"))].reduce<string[]>((all, { segment }) => {
  // Newer browsers keep joined letters such as "स्त" together, and older ones don't. This makes them agree, so the server and the page count alike.
  if (/[\u094d\u0c4d\u0ccd][\u200c\u200d]?$/.test(all.at(-1) ?? "")) all.push(all.pop()! + segment);
  else all.push(segment);
  return all;
}, []);

export const PAIRS = 6;

export function makeMatch(words: ChapterWord[], random = Math.random): MatchPuzzle {
  const chosen = shuffled(words, random).slice(0, PAIRS);
  return { cards: shuffled(chosen.flatMap(({ word, meaning }, pair) => [{ text: word, pair, word: true }, { text: meaning, pair, word: false }]), random) };
}


/** The answers go to the database, not to the browser. */
export function makeGuess(words: ChapterWord[], random = Math.random): { puzzle: GuessPuzzle; answers: string[] } {
  const chosen = shuffled(words, random).slice(0, 5);
  return {
    answers: chosen.map((w) => w.word.normalize("NFC").toLowerCase()),
    puzzle: {
      items: chosen.map(({ word, clue }) => {
        const own = letters(word.toLowerCase());
        const extra = shuffled([...EXTRA_LETTERS[lettersOf(word)]].filter((l) => !own.includes(l)), random).slice(0, 2);
        return { clue, tiles: shuffled([...own, ...extra], random), size: own.length };
      }),
    },
  };
}
