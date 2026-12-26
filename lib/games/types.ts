import { z } from "zod";

export type GameKind = "memory" | "guess" | "ladder";

/** Memory Match and Guess the Word are made from a chapter. Word Ladder only borrows words from it. */
export const startRequest = z.object({
  game: z.enum(["memory", "guess", "ladder"]),
  bookId: z.uuid().optional(),
  chapter: z.int().min(0).max(599).optional(),
});

const session = z.uuid();
const word = z.string().trim().toLowerCase().regex(/^[a-z]{1,12}$/);

/** A move the browser wants checked. The answer comes from the server. */
export const checkRequest = z.discriminatedUnion("game", [
  z.object({ game: z.literal("memory"), session, a: z.int().min(0).max(11), b: z.int().min(0).max(11) }),
  z.object({ game: z.literal("guess"), session, guess: word, clue: z.int().min(0).max(3) }),
  z.object({ game: z.literal("ladder"), session, from: word, word }),
]);

/** What the browser says it did. The server checks every part of it. */
export const finishRequest = z.discriminatedUnion("game", [
  z.object({ game: z.literal("memory"), session, pairs: z.array(z.tuple([z.int().min(0).max(11), z.int().min(0).max(11)])).max(6) }),
  z.object({ game: z.literal("guess"), session, guess: word }),
  z.object({ game: z.literal("ladder"), session, path: z.array(word).min(2).max(14) }),
]);

export type CheckRequest = z.infer<typeof checkRequest>;
export type FinishRequest = z.infer<typeof finishRequest>;

/** What starting a game sends back. Never the solution. */
export type Started =
  | { game: "memory"; session: string; cards: string[] }
  | { game: "guess"; session: string; length: number; clue: string; clues: number }
  | { game: "ladder"; session: string; start: string; end: string; steps: number };

/** A started game before the server has given it a session. */
export type Setup = Started extends infer S ? (S extends unknown ? Omit<S, "session"> : never) : never;

export type Checked =
  | { game: "memory"; match: boolean }
  | { game: "guess"; correct: boolean; clue: string | null }
  | { game: "ladder"; valid: boolean; reason: string };

export interface Finished {
  /** Did the reward give a life. */
  life: boolean;
  xp: number;
  /** The day's limit was already used up, so nothing was given. */
  capped: boolean;
  lives: number;
  locked: boolean;
}
