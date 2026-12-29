import type { Fragment } from "./pagination";
import { type Language, lettersOf } from "@/lib/languages";

/** One stretch of the chapter that is voiced together. */
export interface Clip {
  text: string;
  language: Language;
  /** Which pieces of the book it reads. `at` is where each one starts inside `text`. */
  parts: (Fragment & { at: number })[];
}

/**
 * The most letters in a clip. Short lines are joined up to this length, so a page of dialogue isn't dozens of requests, and longer paragraphs are cut.
 * Small clips start sooner, and stay under the 30 seconds in which Sarvam can time each word. Indian languages take longer to say.
 */
const LONGEST: Record<Language, number> = { en: 320, ta: 260, hi: 260, te: 260, kn: 260 };

/** Where the last match ends, if it isn't so early that the voice would stop after a few words. */
const endOf = (text: string, mark: RegExp) => [...text.matchAll(mark)].map((m) => m.index + m[0].length).findLast((end) => end > text.length / 3);

/** Cuts a long paragraph between sentences. A very long sentence is cut at a comma, or else between words. */
function pieces(text: string): [number, number][] {
  const cuts: [number, number][] = [];
  const most = LONGEST[lettersOf(text)];
  let start = 0;
  while (text.length - start > most) {
    const window = text.slice(start, start + most);
    const end = endOf(window, /[.!?…।]["'”’)\]]*\s+/gu) ?? endOf(window, /[,;:—]["'”’)\]]*\s+/gu) ?? window.lastIndexOf(" ") + 1;
    const next = start + (end || most);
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
      const language = lettersOf(text);
      const last = clips.at(-1);
      if (last && last.language === language && last.text.length + text.length <= LONGEST[language]) {
        last.parts.push({ paragraph: index, start, end, at: last.text.length + 2 });
        last.text += `\n\n${text}`;
      } else {
        clips.push({ text, language, parts: [{ paragraph: index, start, end, at: 0 }] });
      }
    }
  });
  return clips;
}

/** Where the voice is in the book, judged by how much of the clip has played. It's close, not exact. It is used until the time of each word is known. */
export const placeIn = (clip: Clip, played: number) => placeAt(clip, Math.min(1, Math.max(0, played)) * clip.text.length);

/** The place in the book for a letter of the clip. */
export function placeAt(clip: Clip, at: number): { paragraph: number; offset: number } {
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
