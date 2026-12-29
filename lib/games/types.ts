import { z } from "zod";
import { LANGUAGES } from "@/lib/languages";

export const GAMES = ["match", "guess", "ladder", "number", "equation", "builder", "honey", "reflex"] as const;
export type GameKind = (typeof GAMES)[number];

export const ABOUT: Record<GameKind, { name: string; how: string; words: boolean }> = {
  match: { name: "Memory Match", how: "Turn over two cards at a time, and pair each word from your chapter with its meaning.", words: true },
  guess: { name: "Guess the Word", how: "Read the clue and spell the word from your chapter. You get three tries at each.", words: true },
  ladder: { name: "Word Ladder", how: "Change one letter at a time to turn the first word into the last. Every step must be a real English word.", words: false },
  number: { name: "Guess the Number", how: "Find the hidden number. Each try tells you to go higher or lower, and clues arrive on the way.", words: false },
  equation: { name: "Guess the Equation", how: "Work out the hidden equation in six tries. Each try shows which numbers and signs belong.", words: false },
  builder: { name: "Word Builder", how: "Make as many English words as you can from one set of letters. Each word needs three letters or more.", words: false },
  honey: { name: "Catch the Honey", how: "Move the bee basket to catch 10 drops of honey. Missing 5 drops, or catching leaves, ends the game.", words: false },
  reflex: { name: "Bee Reflex", how: "Tap each bee as it pops up in the flowers. Catch 8 bees, and don't touch the bugs.", words: false },
};

/** A word from a chapter, with help to learn it. */
export interface ChapterWord {
  word: string;
  meaning: string;
  clue: string;
  paragraph: number;
}

export interface MatchPuzzle { cards: { text: string; pair: number; word: boolean }[] }
export interface GuessPuzzle { items: { clue: string; tiles: string[]; size: number }[] }
export interface LadderPuzzle { start: string; target: string; best: number }
export interface NumberPuzzle { max: number; tries: number }
export interface EquationPuzzle { size: number; tries: number }
export interface BuilderPuzzle { letters: string[]; need: number }
/** Drops fall from `x` per cent across, `at` ms after the start, and take `fall` ms to land. */
export interface HoneyPuzzle { drops: { leaf: boolean; x: number; at: number }[]; win: number; lose: number; fall: number }
/** Round `n` shows a bee or a bug in flower `cell` from `n * step` ms. */
export interface ReflexPuzzle { rounds: { cell: number; bee: boolean }[]; win: number; step: number }
export interface Puzzles {
  match: MatchPuzzle;
  guess: GuessPuzzle;
  ladder: LadderPuzzle;
  number: NumberPuzzle;
  equation: EquationPuzzle;
  builder: BuilderPuzzle;
  honey: HoneyPuzzle;
  reflex: ReflexPuzzle;
}

export type Game = { [K in GameKind]: { id: string; kind: K; puzzle: Puzzles[K]; language: string | null } }[GameKind];

/** One word in Guess the Word. The word itself arrives only when it's guessed or given up. */
export interface Guessed {
  hit: boolean;
  misses: number;
  done: boolean;
  word?: string;
  end?: Won;
}

/** What finishing a game brought. */
export interface Won {
  won: boolean;
  xp: number;
  life: boolean;
  lives: number;
}

export const gameRequest = z.object({
  kind: z.enum(GAMES),
  bookId: z.uuid().optional(),
  chapter: z.int().min(0).max(599).optional(),
  language: z.enum(LANGUAGES).default("en"),
});
