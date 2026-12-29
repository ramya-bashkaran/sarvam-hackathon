import { VOICES } from "@/lib/sarvam/speech";
import type { Expression } from "@/lib/sarvam/expression";

/** Professor Bee's voice in each language: warm, a little slower than chat, and steady. */
export const PROFESSOR_VOICE = { en: VOICES.en.bee, ta: VOICES.ta.bee, hi: VOICES.hi.bee, te: VOICES.te.bee, kn: VOICES.kn.bee } as const;
export const PROFESSOR_EXPRESSION: Expression = { pace: 0.97, temperature: 0.6 };

/** Most that one request to Bulbul may say. */
export const MAX_SPOKEN = 2500;

/** What a lesson sounds like read aloud: no source numbers, links or marks that would be spoken as symbols. Long text stops at a sentence. */
export function speakable(text: string, max = MAX_SPOKEN): string {
  const clean = text
    .normalize("NFC")
    .replace(/\[\d+(?:\s*,\s*\d+)*\]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^\s*(?:[-•]|\d+\.)\s+/gm, "")
    .replace(/[*`#>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "), cut.lastIndexOf("। "));
  return end > max / 2 ? cut.slice(0, end + 1) : cut;
}
