/**
 * How each line is said. `pace` goes from 0.5 to 2, where 1 is normal. `temperature` goes from 0.01 to 1, and higher is more expressive.
 * Listen to them with scripts/voice-samples.mjs. Keep this file free of imports, so the script can read it.
 */
export interface Expression {
  pace: number;
  temperature: number;
}

/** For a podcast line. The model picks one for each turn. */
export const TONES = {
  warm: { pace: 1, temperature: 0.7 },
  curious: { pace: 1.03, temperature: 0.8 },
  excited: { pace: 1.08, temperature: 0.95 },
  playful: { pace: 1.06, temperature: 0.9 },
  thoughtful: { pace: 0.93, temperature: 0.65 },
  hushed: { pace: 0.88, temperature: 0.8 },
} satisfies Record<string, Expression>;
export type Tone = keyof typeof TONES;

/** For a book read aloud. After a change here, chapters are voiced again. */
export const READING = {
  /** Stories take their time. */
  story: { pace: 0.92, temperature: 0.8 },
  /** Study books and other facts: steady and clear. */
  facts: { pace: 0.95, temperature: 0.45 },
} satisfies Record<string, Expression>;

/** A story follows the feeling of its scene, as the paper's colour does. */
const SCENES: Record<string, Expression> = {
  calm: { pace: 0.88, temperature: 0.65 },
  joyful: { pace: 0.98, temperature: 0.9 },
  tense: { pace: 1, temperature: 0.9 },
  sad: { pace: 0.86, temperature: 0.75 },
  wonder: { pace: 0.9, temperature: 0.85 },
  dark: { pace: 0.87, temperature: 0.8 },
};

const FACTS = ["study", "history", "general"];

export function readingExpression(genre: string, mood: string | null): Expression {
  if (FACTS.includes(genre)) return READING.facts;
  return (mood && SCENES[mood]) || READING.story;
}
