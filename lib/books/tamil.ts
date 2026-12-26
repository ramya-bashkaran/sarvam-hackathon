/** ெ, ே and ை are printed before their letter but typed after it. */
const BEFORE = "\u0bc6-\u0bc8";
const LETTER = "(?:க்ஷ|[\u0b95-\u0bb9])";
const MISPLACED = new RegExp(`(?<![\u0b95-\u0bb9])[${BEFORE}]${LETTER}`, "gu");
const PRINTED = new RegExp(`([${BEFORE}])(${LETTER})`, "gu");

/**
 * Whether text stores Tamil vowel signs in printed order, as many PDFs do.
 * In properly typed Tamil these signs always follow a consonant.
 */
export function isPrintedOrder(text: string): boolean {
  const signs = text.match(new RegExp(`[${BEFORE}]`, "gu"))?.length ?? 0;
  return signs > 0 && (text.match(MISPLACED)?.length ?? 0) / signs > 0.1;
}

/** Puts vowel signs after their letters. The two halves of ொ and ோ join up again too. */
export function toTypedOrder(text: string): string {
  return text.replace(PRINTED, "$2$1").normalize("NFC");
}
