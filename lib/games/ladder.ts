/** Word Ladder rules. Every step changes one letter and lands on a real word. No model is used. */

export const WORD_LENGTH = 4;
/** The shortest ladder a game may ask for, and the longest. Counted in steps. */
export const LADDER_STEPS = { least: 3, most: 5 } as const;
/** The most words a reader may use, start and end included. */
export const LADDER_LONGEST = 14;

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** Words one letter away from this one. */
export function neighbours(word: string, words: ReadonlySet<string>): string[] {
  const found: string[] = [];
  for (let i = 0; i < word.length; i++) {
    for (const letter of LETTERS) {
      if (letter === word[i]) continue;
      const next = word.slice(0, i) + letter + word.slice(i + 1);
      if (words.has(next)) found.push(next);
    }
  }
  return found;
}

/** One step of a ladder: a real word, exactly one letter different. */
export function isStep(from: string, to: string, words: ReadonlySet<string>): boolean {
  if (from.length !== to.length || !words.has(from) || !words.has(to)) return false;
  let different = 0;
  for (let i = 0; i < from.length; i++) if (from[i] !== to[i]) different++;
  return different === 1;
}

/** Steps from `start` to every word within `depth`. */
function distances(start: string, words: ReadonlySet<string>, depth: number): Map<string, number> {
  const seen = new Map<string, number>([[start, 0]]);
  let frontier = [start];
  for (let step = 1; step <= depth; step++) {
    const next: string[] = [];
    for (const word of frontier) {
      for (const other of neighbours(word, words)) {
        if (seen.has(other)) continue;
        seen.set(other, step);
        next.push(other);
      }
    }
    frontier = next;
  }
  return seen;
}

export interface Ladder {
  start: string;
  end: string;
  /** The fewest steps between them. */
  steps: number;
}

const pick = <T>(items: T[], random: () => number): T => items[Math.floor(random() * items.length)];

/**
 * Chooses two words that can be joined in three to five steps. Words from the book are preferred, so the ladder
 * is made of words the reader has met. Returns null when no pair is found.
 */
export function makeLadder(words: ReadonlySet<string>, seeds: readonly string[], random: () => number = Math.random): Ladder | null {
  const linked = (word: string, least: number) => neighbours(word, words).length >= least;
  const fromBook = [...new Set(seeds)].filter((word) => words.has(word) && linked(word, 3));
  // Few book words: any well-connected word will do.
  const starts = fromBook.length >= 5 ? fromBook : [...words].filter((word) => linked(word, 6));
  const preferred = new Set(fromBook);
  if (starts.length === 0) return null;

  for (let attempt = 0; attempt < 40; attempt++) {
    const start = pick(starts, random);
    const reach = distances(start, words, LADDER_STEPS.most);
    const ends = [...reach].filter(([word, steps]) => steps >= LADDER_STEPS.least && linked(word, 3));
    if (ends.length === 0) continue;
    const known = ends.filter(([word]) => preferred.has(word));
    const [end, steps] = pick(known.length > 0 ? known : ends, random);
    return { start, end, steps };
  }
  return null;
}

export type LadderCheck = { ok: true } | { ok: false; reason: string };

/** Checks a whole ladder from the start word to the end word. */
export function checkLadder(path: readonly string[], start: string, end: string, words: ReadonlySet<string>): LadderCheck {
  if (path[0] !== start || path[path.length - 1] !== end) return { ok: false, reason: "A ladder starts and ends on the words given." };
  if (path.length > LADDER_LONGEST) return { ok: false, reason: "That ladder is too long." };
  if (new Set(path).size !== path.length) return { ok: false, reason: "A word can be used once." };
  for (let i = 1; i < path.length; i++) {
    if (!isStep(path[i - 1], path[i], words)) return { ok: false, reason: `${path[i - 1]} to ${path[i]} isn't a step.` };
  }
  return { ok: true };
}
