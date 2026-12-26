/** Small checks shared by the games that are made from a chapter. */

export const plain = (text: string) => text.replace(/[\u2018\u2019\u02bc]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

/** A Tamil chapter has no English words to look for, so the games can't check their words against it. */
export function mostlyTamil(text: string): boolean {
  const tamil = text.match(/\p{Script=Tamil}/gu)?.length ?? 0;
  return tamil > text.length * 0.2;
}

/** True when the chapter uses this word or one of the longer words in a phrase. */
export function usedIn(chapter: string, phrase: string): boolean {
  const text = plain(chapter);
  const wanted = plain(phrase).split(/[^\p{L}\p{N}']+/u).filter((w) => w.length >= 3);
  return wanted.length > 0 && wanted.some((w) => text.includes(w));
}

/** Fisher-Yates. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
