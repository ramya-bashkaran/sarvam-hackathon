import type { Fragment } from "./pagination";

/** One stretch of the chapter that is voiced together. */
export interface Clip {
  text: string;
  language: "en" | "ta";
  /** Which pieces of the book it reads. `at` is where each one starts inside `text`. */
  parts: (Fragment & { at: number })[];
}

/** Short lines are joined up to this length, so a page of dialogue isn't dozens of requests. */
const JOINED = 450;
/** A longer paragraph is cut between sentences, so the first words arrive quickly. */
const LONGEST = 800;

/** Cuts a long paragraph between sentences, or between words when one sentence is very long. */
function pieces(text: string): [number, number][] {
  const cuts: [number, number][] = [];
  let start = 0;
  while (text.length - start > LONGEST) {
    const window = text.slice(start, start + LONGEST);
    const sentences = [...window.matchAll(/[.!?…]["'”’)\]]*\s+/gu)].map((m) => m.index + m[0].length);
    const end = sentences.at(-1) ?? window.lastIndexOf(" ") + 1;
    const next = start + (end || LONGEST);
    cuts.push([start, next]);
    start = next;
  }
  cuts.push([start, text.length]);
  return cuts;
}

/** Splits a chapter into clips. The browser and the server both do this, so they always agree on what each clip says. */
export function clipsOf(paragraphs: string[]): Clip[] {
  const clips: Clip[] = [];
  paragraphs.forEach((paragraph, index) => {
    for (const [start, end] of pieces(paragraph)) {
      // Marks such as _this_ and *that* would be read out. A space keeps every letter in its place.
      const text = paragraph.slice(start, end).replace(/[*_#|]/g, " ");
      if (!/[\p{L}\p{N}]/u.test(text)) continue;
      const language = /\p{Script=Tamil}/u.test(text) ? "ta" : "en";
      const last = clips.at(-1);
      if (last && last.language === language && last.text.length + text.length <= JOINED) {
        last.parts.push({ paragraph: index, start, end, at: last.text.length + 2 });
        last.text += `\n\n${text}`;
      } else {
        clips.push({ text, language, parts: [{ paragraph: index, start, end, at: 0 }] });
      }
    }
  });
  return clips;
}

/** Where the voice is in the book, judged by how much of the clip has played. Sarvam gives no times for words, so this is close and not exact. */
export function placeIn(clip: Clip, played: number): { paragraph: number; offset: number } {
  const at = Math.min(1, Math.max(0, played)) * clip.text.length;
  const part = clip.parts.findLast((p) => p.at <= at) ?? clip.parts[0];
  return { paragraph: part.paragraph, offset: Math.min(part.end - 1, part.start + Math.floor(at - part.at)) };
}

/** The clip that holds a place in the book, and how far into it that is. Past the last words, it starts again from the top. */
export function clipAt(clips: Clip[], paragraph: number, offset = 0): { clip: number; played: number } {
  for (let clip = 0; clip < clips.length; clip++) {
    const part = clips[clip].parts.find((p) => p.paragraph > paragraph || (p.paragraph === paragraph && p.end > offset));
    if (part) return { clip, played: (part.at + (part.paragraph === paragraph ? Math.max(0, offset - part.start) : 0)) / clips[clip].text.length };
  }
  return { clip: 0, played: 0 };
}
