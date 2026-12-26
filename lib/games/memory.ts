import { mostlyTamil, plain, shuffled, usedIn } from "./text";

/** One pair for Memory Match: something from the book and what it means. */
export interface Pair {
  term: string;
  meaning: string;
}

export const PAIRS = { least: 4, most: 6 } as const;

const between = (text: string, least: number, most: number) => text.length >= least && text.length <= most;

/**
 * Keeps the pairs that can be trusted. A term from the book must be found in the chapter, and no term or meaning
 * can appear twice, because a card that fits two others makes the game unfair. Null when too few remain.
 */
export function tidyPairs(raw: Pair[], paragraphs: readonly string[]): Pair[] | null {
  const chapter = paragraphs.join(" ");
  const checkText = !mostlyTamil(chapter);
  const used = new Set<string>();
  const kept: Pair[] = [];
  for (const item of raw) {
    if (kept.length === PAIRS.most) break;
    const term = item.term.trim();
    const meaning = item.meaning.trim();
    if (!between(term, 1, 30) || !between(meaning, 3, 70)) continue;
    const keys = [plain(term), plain(meaning)];
    if (keys[0] === keys[1] || keys.some((k) => used.has(k))) continue;
    if (checkText && !usedIn(chapter, term)) continue;
    keys.forEach((k) => used.add(k));
    kept.push({ term, meaning });
  }
  return kept.length >= PAIRS.least ? kept : null;
}

export interface Deal {
  /** What each card says, in the order the reader sees them. */
  cards: string[];
  /** For each card, which pair it belongs to. Stays on the server. */
  pairOf: number[];
}

export function deal(pairs: readonly Pair[], random: () => number = Math.random): Deal {
  const faces = pairs.flatMap((pair, id) => [{ text: pair.term, id }, { text: pair.meaning, id }]);
  const mixed = shuffled(faces, random);
  return { cards: mixed.map((f) => f.text), pairOf: mixed.map((f) => f.id) };
}

export const isMatch = (pairOf: readonly number[], a: number, b: number) =>
  a !== b && Number.isInteger(a) && Number.isInteger(b) && pairOf[a] !== undefined && pairOf[a] === pairOf[b];

/** Every card has been matched with its partner, once. */
export function allMatched(pairOf: readonly number[], found: readonly (readonly [number, number])[]): boolean {
  if (found.length * 2 !== pairOf.length) return false;
  const used = new Set<number>();
  for (const [a, b] of found) {
    if (!isMatch(pairOf, a, b) || used.has(a) || used.has(b)) return false;
    used.add(a);
    used.add(b);
  }
  return used.size === pairOf.length;
}
