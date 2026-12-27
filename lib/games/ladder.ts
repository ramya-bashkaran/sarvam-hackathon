import type { LadderPuzzle } from "./types";

/** Whether two words of the same length differ in exactly one place. */
export const oneApart = (a: string, b: string) => a.length === b.length && [...a].filter((c, i) => c !== b[i]).length === 1;

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const around = (word: string, words: Set<string>) =>
  [...word].flatMap((c, i) => [...LETTERS].filter((l) => l !== c).map((l) => word.slice(0, i) + l + word.slice(i + 1))).filter((w) => words.has(w));

/** How many steps away each word is from this one. */
function distances(from: string, words: Set<string>): Map<string, number> {
  const steps = new Map([[from, 0]]);
  for (const word of steps.keys()) {
    for (const next of around(word, words)) if (!steps.has(next)) steps.set(next, steps.get(word)! + 1);
  }
  return steps;
}

/** The shortest way from one word to another, both included. Null when there is none. */
export function shortest(start: string, target: string, words: Set<string>): string[] | null {
  const steps = distances(target, words);
  if (!steps.has(start)) return null;
  const path = [start];
  while (path.at(-1) !== target) {
    const word = path.at(-1)!;
    path.push(around(word, words).find((w) => steps.get(w) === steps.get(word)! - 1)!);
  }
  return path;
}

/** What is wrong with the next step, in words for the player. Empty when it's fine. */
export function stepProblem(from: string, to: string, words: Set<string>): string {
  if (to.length !== from.length) return `Use a word with ${from.length} letters.`;
  if (from === to) return "That's the word you already have.";
  if (!oneApart(from, to)) return `Change just one letter of ${from.toUpperCase()}.`;
  if (!words.has(to)) return `${to.toUpperCase()} isn't in our word list. Try another.`;
  return "";
}

/** Picks two everyday words that can be joined, using only everyday words on at least one way there. */
export function makeLadder(common: string[], steps: number, random = Math.random): LadderPuzzle {
  const words = new Set(common);
  for (let tries = 0; tries < 200; tries++) {
    const start = common[Math.floor(random() * common.length)];
    // No letter may stay in place for free, so the puzzle feels like a real change.
    const ends = [...distances(start, words)].filter(([word, n]) => n === steps && [...word].filter((c, i) => c === start[i]).length <= 1);
    if (ends.length) return { start, target: ends[Math.floor(random() * ends.length)][0], best: steps };
  }
  return { start: "cold", target: "warm", best: 4 };
}
