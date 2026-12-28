export const MYSTERY_TYPES = ["character", "clue", "word", "riddle", "ordering", "prediction"] as const;
export type MysteryType = (typeof MYSTERY_TYPES)[number];
export type MysteryDifficulty = "easy" | "medium" | "hard";
export type MysteryKind = "choice" | "text" | "order" | "prediction";
export type MysteryStatus = "open" | "waiting" | "solved" | "failed" | "expired";

/** How each type is answered. The database checks the same table. */
export const KIND_FOR: Record<MysteryType, MysteryKind> = {
  character: "choice", clue: "text", word: "text", riddle: "text", ordering: "order", prediction: "prediction",
};

export const TYPE_LABEL: Record<MysteryType, string> = {
  character: "Who am I?", clue: "Book clues", word: "Word puzzle", riddle: "Riddle", ordering: "Put in order", prediction: "Prediction",
};

/** What the browser needs to show a challenge. Never the answer. */
export interface MysteryPayload {
  options?: string[];
  clues?: string[];
  /** The sentence with a gap, for the word puzzle. */
  clue?: string;
  tiles?: string[];
  items?: string[];
}

export interface MysteryChallenge {
  id: string;
  day: string;
  type: MysteryType;
  difficulty: MysteryDifficulty;
  kind: MysteryKind;
  prompt: string;
  payload: MysteryPayload;
  bookTitle: string | null;
  chapter: number;
  status: MysteryStatus;
  expiresAt: string;
  /** The server's clock when this was sent, so the countdown doesn't trust the browser's clock. */
  serverNow: string;
  attemptsLeft: number;
  hintsTotal: number;
  hintsUsed: number;
  hints: string[];
  reward: { xp: number; points: number };
  xpGranted: number | null;
  pointsGranted: number | null;
  /** Only once the challenge is over. */
  answer: string | null;
  prediction: string | null;
  /** A waiting prediction whose next chapter has been read. */
  ready: boolean;
  solvedTotal: number;
  /** Only on the answer to an answer. */
  correct?: boolean | null;
  judge?: boolean;
}

export interface MysteryHistoryItem {
  id: string;
  day: string;
  type: MysteryType;
  difficulty: MysteryDifficulty;
  status: MysteryStatus;
  createdAt: string;
  bookTitle: string | null;
  xpGranted: number | null;
  pointsGranted: number | null;
  ready: boolean;
}

/** A challenge ready to be saved. The answer and hints go to the private key. */
export interface BuiltMystery {
  type: MysteryType;
  kind: MysteryKind;
  prompt: string;
  payload: MysteryPayload;
  answer: string;
  variants: string[];
  hints: string[];
}

export const SOLVED_FOR_REWARD = 10;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A different kind each day, without repeating yesterday's. The same reader and day always give the same kind. */
export function pickType(seed: string, eligible: MysteryType[], yesterday: MysteryType | null): MysteryType {
  const fresh = eligible.filter((t) => t !== yesterday);
  const pool = fresh.length > 0 ? fresh : eligible;
  return pool[hash(seed) % pool.length];
}

/** New readers start gently. Experienced readers get harder ones. */
export function pickDifficulty(level: "beginner" | "experienced", seed: string): MysteryDifficulty {
  const options: MysteryDifficulty[] = level === "experienced" ? ["medium", "hard", "hard"] : ["easy", "easy", "medium"];
  return options[hash(seed + level) % options.length];
}

/** Seconds left on the countdown, from the server's clock. */
export function secondsLeft(challenge: Pick<MysteryChallenge, "expiresAt" | "serverNow">, receivedAt: number, now = Date.now()): number {
  const left = Date.parse(challenge.expiresAt) - Date.parse(challenge.serverNow) - (now - receivedAt);
  return Math.max(0, Math.ceil(left / 1000));
}
