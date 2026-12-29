import type { Source } from "./types";
import { isIndian } from "@/lib/languages";

export interface Passage {
  chapter: number;
  paragraph: number;
  text: string;
}

const COMMON = new Set(
  ("the and for are was were with that this what who why how when where which does did has have had his her him she they them their its " +
    "you your from into about than then there here will would could should can may might not but all any one some because chapter book mean means " +
    "tell explain please say said out over after before " +
    "என்ன ஏன் எப்படி யார் எங்கே எப்போது இந்த அந்த ஒரு என்று என்பது மற்றும் இது அது அவர் அவன் அவள் இருந்தது " +
    "क्या क्यों कैसे कौन कहाँ कब यह वह इस उस और एक का की के में से को ने है हैं था थी थे पर तो भी नहीं लिए साथ " +
    "ఏమిటి ఎందుకు ఎలా ఎవరు ఎక్కడ ఎప్పుడు ఇది అది ఒక మరియు అని ఈ ఆ వారు అతను ఆమె ఉంది " +
    "ಏನು ಏಕೆ ಯಾಕೆ ಹೇಗೆ ಯಾರು ಎಲ್ಲಿ ಯಾವಾಗ ಇದು ಅದು ಒಂದು ಮತ್ತು ಎಂದು ಈ ಆ ಅವರು ಅವನು ಅವಳು ಇದೆ").split(" "),
);

/** The words worth searching for. Long words in Indian languages lose their ending, so other forms still match. */
export function keywords(text: string): string[] {
  const words = text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) ?? [];
  const useful = words.filter((w) => w.length >= 3 && !COMMON.has(w)).map((w) => (isIndian(w) && w.length > 6 ? w.slice(0, -3) : w));
  return [...new Set(useful)].sort((a, b) => b.length - a.length).slice(0, 12);
}

/** How many characters fit safely. Indian languages use more tokens for each character than English. */
export function budgetFor(sample: string, size: "chat" | "chapter"): number {
  const indian = isIndian(sample);
  if (size === "chat") return indian ? 14_000 : 36_000;
  return indian ? 70_000 : 240_000;
}

/** The paragraphs around the reader's place, growing outwards until the budget is spent. */
export function aroundFocus(paragraphs: string[], focus: number, budget: number): { from: number; to: number } {
  let from = Math.min(Math.max(focus, 0), paragraphs.length - 1);
  let to = from + 1;
  let used = paragraphs[from]?.length ?? 0;
  for (;;) {
    const before = from > 0 && used + paragraphs[from - 1].length <= budget;
    if (before) used += paragraphs[--from].length;
    const after = to < paragraphs.length && used + paragraphs[to].length <= budget;
    if (after) used += paragraphs[to++].length;
    if (!before && !after) return { from, to };
  }
}

/** Numbers each passage, so answers can only link to passages that exist. `after` carries on from earlier numbers. */
export function numberPassages(passages: Passage[], after = 0): { sources: Source[]; text: string } {
  const sources = passages.map((p, i) => ({ label: after + i + 1, chapter: p.chapter, paragraph: p.paragraph }));
  const text = passages.map((p, i) => `[${after + i + 1}] (chapter ${p.chapter + 1}) ${p.text}`).join("\n");
  return { sources, text };
}
