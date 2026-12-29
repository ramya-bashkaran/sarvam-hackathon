import type { Block, RawChapter } from "./types";
import { BEFORE, AFTER, isExtra } from "./extras";
import { compact, countWords, textOf } from "./words";
import { CHAPTER_WORD, lettersOf } from "@/lib/languages";

type Paragraph = string | Block;

const wordsIn = (paragraphs: Paragraph[]) => paragraphs.reduce((sum, p) => sum + countWords(textOf(p)), 0);
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

// Chapters headed only by a number ---------------------------------------------

const UNITS = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["twenty", "thirty", "forty", "fifty"];
const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };

/** The number a line stands for when it says nothing else: 4, IV or FOUR. */
export function loneNumber(text: string): number | null {
  const plain = text.replace(/[-–—.\s]+$|^[-–—\s]+/g, "").toLowerCase();
  if (/^\d{1,3}$/.test(plain)) return Number(plain);
  if (/^(?=[ivxlc])(c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/.test(plain)) {
    return [...plain].reduce((sum, c, i, all) => sum + (ROMAN[c] < (ROMAN[all[i + 1]] ?? 0) ? -ROMAN[c] : ROMAN[c]), 0);
  }
  const [first, second] = plain.split(/[\s-]+/);
  const ten = TENS.indexOf(first);
  if (ten >= 0) return (ten + 2) * 10 + (second ? UNITS.indexOf(second) + 1 : 0);
  return second === undefined && UNITS.includes(first) ? UNITS.indexOf(first) + 1 : null;
}

interface Numbered {
  value: number;
  /** How far into the book it stands, in pages or in words. */
  at: number;
}

/** Finds numbers that count up through the book: 1, 2, 3. One may be missing. Counting can start again in each part of a book. */
export function countingUp<T extends Numbered>(all: T[], enough: (chain: T[]) => boolean): T[] {
  if (all.length < 3) return [];
  interface Link { item: T; length: number; before?: Link }
  const best = new Map<number, Link>();
  let longest: Link | undefined;
  for (const item of all) {
    const before = [best.get(item.value - 1), best.get(item.value - 2)].filter((l): l is Link => Boolean(l)).sort((a, b) => b.length - a.length)[0];
    if (!before && item.value > 3) continue;
    const link: Link = { item, length: (before?.length ?? 0) + 1, before };
    // On a tie the later one wins, because a contents page comes before the chapters it lists.
    if (link.length >= (best.get(item.value)?.length ?? 0)) best.set(item.value, link);
    if (link.length >= (longest?.length ?? 0)) longest = link;
  }
  const chain: T[] = [];
  for (let link = longest; link; link = link.before) chain.unshift(link.item);
  if (chain.length < 3 || !enough(chain)) return [];
  const from = all.indexOf(chain[0]);
  const to = all.indexOf(chain[chain.length - 1]);
  return [...countingUp(all.slice(0, from), enough), ...chain, ...countingUp(all.slice(to + 1), enough)];
}

export const gapsBetween = (chain: Numbered[]) => median(chain.slice(1).map((item, i) => item.at - chain[i].at));

/** Splits text at headings that are only a number. Returns null when there are none. */
export function splitAtNumbers(paragraphs: Paragraph[], outer = ""): RawChapter[] | null {
  let words = 0;
  const found: (Numbered & { index: number })[] = [];
  paragraphs.forEach((p, index) => {
    const value = typeof p === "string" || p.style === "heading" ? loneNumber(textOf(p)) : null;
    if (value) found.push({ value, at: words, index });
    words += countWords(textOf(p));
  });
  const starts = countingUp(found, (chain) => gapsBetween(chain) >= 120);
  if (!starts.length) return null;

  const word = CHAPTER_WORD[lettersOf(paragraphs.slice(0, 200).map(textOf).join(" "))];
  const inside = /^(part|book|section|volume|பாகம்|பகுதி|भाग|खंड|భాగం|ಭಾಗ)/i.test(outer) ? `${outer}: ` : "";
  const chapters = starts.map(({ value, index }, i): RawChapter => {
    const rest = paragraphs.slice(index + 1, starts[i + 1]?.index);
    const name = rest[0];
    const named = name && typeof name !== "string" && name.style === "heading" && rest.length > 1 && textOf(name).length <= 90;
    const title = `${inside}${word} ${value}`;
    return named ? { title: `${title}: ${textOf(name)}`, paragraphs: rest.slice(1) } : { title, paragraphs: rest };
  });
  const before = paragraphs.slice(0, starts[0].index);
  if (before.length) {
    // The first number is often drawn as a picture, so a long beginning before "2" is chapter 1.
    const first = starts[0].value === 2 && wordsIn(before) > 300;
    chapters.unshift({ title: first ? `${inside}${word} 1` : outer || "Opening", paragraphs: before });
  }
  return chapters.filter((c) => c.paragraphs.length > 0);
}

// Contents pages ---------------------------------------------------------------

const heading = (text: string): Block => ({ text, style: "heading" });
const merged = (chapters: RawChapter[]) => chapters.flatMap((c) => (["Opening", BEFORE, AFTER].includes(c.title) ? c.paragraphs : [heading(c.title), ...c.paragraphs]));

/** A contents page can look like a run of tiny chapters whose names all come again later. */
export function foldContents(chapters: RawChapter[]): RawChapter[] {
  const names = chapters.map((c) => compact(c.title));
  // On a contents page, a name may come with its page number, or without its second line.
  const same = (a: string, b: string) => a === b ||
    (a.length > 3 && b.startsWith(a) && !/^\d/.test(b.slice(a.length))) ||
    (b.length > 3 && /\D$/.test(b) && a.startsWith(b) && /^\d{1,4}$/.test(a.slice(b.length)) && b !== "chapter" && b !== "part");
  let last = -1;
  let repeats = 0;
  for (let i = 0; i < chapters.length - 1; i++) {
    if (names[i] && names.slice(i + 1).some((later) => same(names[i], later))) {
      last = i;
      repeats++;
    }
    // The last name on a contents page also collects whatever comes before the first chapter.
    if (wordsIn(chapters[i].paragraphs) >= 100) break;
  }
  if (repeats < 2) return chapters;
  return [{ title: BEFORE, paragraphs: merged(chapters.slice(0, last + 1)) }, ...chapters.slice(last + 1)];
}

// Pages around the story ---------------------------------------------------------

/** Gathers title pages, copyright notices and adverts, so the first and last chapters hold only the book. */
export function frame(chapters: RawChapter[]): RawChapter[] {
  const extra = (c: RawChapter) => isExtra(c.title) || (c.title === "Opening" && wordsIn(c.paragraphs) < 80);
  let from = 0;
  while (from < chapters.length && extra(chapters[from])) from++;
  let to = chapters.length;
  while (to > from && isExtra(chapters[to - 1].title)) to--;
  if (from >= to) return chapters;

  const story = chapters.slice(from, to);
  const after = chapters.slice(to);
  const last = story[story.length - 1];
  const cut = last.paragraphs.findIndex((p, i) => {
    const text = textOf(p);
    const stands = (typeof p !== "string" && p.style === "heading") || !/\p{Ll}/u.test(text);
    return stands && text.length <= 90 && isExtra(text) && wordsIn(last.paragraphs.slice(0, i)) >= 40;
  });
  if (cut > 0) {
    story[story.length - 1] = { ...last, paragraphs: last.paragraphs.slice(0, cut) };
    after.unshift({ title: AFTER, paragraphs: last.paragraphs.slice(cut) });
  }
  return [
    ...(from ? [{ title: BEFORE, paragraphs: merged(chapters.slice(0, from)) }] : []),
    ...story,
    ...(after.length ? [{ title: AFTER, paragraphs: merged(after) }] : []),
  ];
}
