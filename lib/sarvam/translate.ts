import "server-only";
import { splitLongParagraph } from "@/lib/books/text";
import { call, SarvamError } from "./client";
import { type Language, lettersOf } from "@/lib/languages";

export type Target = `${Language}-IN`;

/** Which of Sarvam's translators Readora uses, and how many characters it takes at once. Change it here. */
const TRANSLATORS = { "mayura:v1": 900, "sarvam-translate:v1": 1900 };
export const TRANSLATOR = "mayura:v1" as keyof typeof TRANSLATORS;

async function ask(path: string, body: object, field: string, signal?: AbortSignal): Promise<string> {
  const response = await call(path, { json: body, timeoutMs: 20_000, signal });
  const text = (await response.json().catch(() => null))?.[field];
  if (typeof text !== "string" || !text.trim()) throw new SarvamError("invalid");
  return text;
}

async function inPieces(text: string, max: number, work: (piece: string) => Promise<string>): Promise<string> {
  const done: string[] = [];
  for (const piece of splitLongParagraph(text, max)) done.push((await work(piece)).trim());
  return done.join(" ");
}

/** Translates one short piece. The caller keeps it under the translator's limit. */
export const translate = (text: string, target: Target, signal?: AbortSignal) => ask("/translate", {
  input: text,
  // Only Mayura can work out the language by itself.
  source_language_code: TRANSLATOR === "mayura:v1" ? "auto" : `${lettersOf(text)}-IN`,
  target_language_code: target, model: TRANSLATOR, mode: "formal",
}, "translated_text", signal);

/** Translates a paragraph of any length. */
export const translateAll = (text: string, target: Target) => inPieces(text, TRANSLATORS[TRANSLATOR], (piece) => translate(piece, target));

/** Tamil, Hindi, Telugu or Kannada written in English letters. The sounds stay, the script changes. */
export const inEnglishLetters = (text: string) => inPieces(text, 900, (piece) => ask("/transliterate", {
  input: piece, source_language_code: `${lettersOf(text)}-IN`, target_language_code: "en-IN",
}, "transliterated_text"));
