import "server-only";
import english from "an-array-of-english-words";
import { WORD_LENGTH } from "./ladder";

/** Every four-letter English word, from the `an-array-of-english-words` list. Built once. */
export const FOUR_LETTER_WORDS: ReadonlySet<string> = new Set(
  english.filter((word) => word.length === WORD_LENGTH && /^[a-z]+$/.test(word)),
);

/** The four-letter words a chapter uses, so a ladder can be built from words the reader has met. */
export function wordsInText(paragraphs: readonly string[]): string[] {
  const found = paragraphs.join(" ").toLowerCase().match(/\b[a-z]{4}\b/g) ?? [];
  return [...new Set(found)].filter((word) => FOUR_LETTER_WORDS.has(word));
}
