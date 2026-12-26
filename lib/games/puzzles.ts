import type { ChapterWord, GuessPuzzle, MatchPuzzle } from "./types";

export function shuffled<T>(items: T[], random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Letters as a reader sees them. In Tamil, "கா" is one letter. */
export const letters = (word: string) => [...new Intl.Segmenter("ta", { granularity: "grapheme" }).segment(word.normalize("NFC"))].map((s) => s.segment);

export const PAIRS = 6;

export function makeMatch(words: ChapterWord[], random = Math.random): MatchPuzzle {
  const chosen = shuffled(words, random).slice(0, PAIRS);
  return { cards: shuffled(chosen.flatMap(({ word, meaning }, pair) => [{ text: word, pair, word: true }, { text: meaning, pair, word: false }]), random) };
}

const EXTRA = { en: "aeinorstl", ta: "கதபமரலனயவ" };

/** The answers go to the database, not to the browser. */
export function makeGuess(words: ChapterWord[], random = Math.random): { puzzle: GuessPuzzle; answers: string[] } {
  const chosen = shuffled(words, random).slice(0, 5);
  return {
    answers: chosen.map((w) => w.word.normalize("NFC").toLowerCase()),
    puzzle: {
      items: chosen.map(({ word, clue }) => {
        const own = letters(word.toLowerCase());
        const extra = shuffled([...(/\p{Script=Tamil}/u.test(word) ? EXTRA.ta : EXTRA.en)].filter((l) => !own.includes(l)), random).slice(0, 2);
        return { clue, tiles: shuffled([...own, ...extra], random), size: own.length };
      }),
    },
  };
}
