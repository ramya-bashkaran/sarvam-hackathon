import { describe, expect, it } from "vitest";
import { pageOf, paginate, placeOn, type Fragment, type Page } from "@/lib/pagination";

/** 10 characters a line, plus one line of space above each piece. */
const lines = ({ start, end }: Fragment) => Math.ceil((end - start) / 10) + 1;

const rebuilt = (paragraphs: string[], pages: Page[]) =>
  paragraphs.map((_, p) => pages.flat().filter((f) => f.paragraph === p).map((f) => f));

describe("paginate", () => {
  const book = ["one two three", "four five six seven eight nine", "ten", "eleven twelve thirteen fourteen fifteen sixteen"];

  it("keeps every character exactly once, in order", () => {
    for (const capacity of [3, 4, 6, 9, 30]) {
      const pages = paginate(book, capacity, lines);
      rebuilt(book, pages).forEach((pieces, p) => {
        expect(pieces[0].start).toBe(0);
        expect(pieces.at(-1)!.end).toBe(book[p].length);
        pieces.slice(1).forEach((piece, i) => expect(piece.start).toBe(pieces[i].end));
      });
    }
  });

  it("puts everything on one page when it fits", () => {
    const pages = paginate(book, 100, lines);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toEqual(book.map((text, paragraph) => ({ paragraph, start: 0, end: text.length })));
  });

  it("never goes over a page, unless one word is too big for a page", () => {
    const pages = paginate(book, 6, lines);
    pages.forEach((page) => expect(page.reduce((sum, f) => sum + lines(f), 0)).toBeLessThanOrEqual(6));
    expect(pages.length).toBeGreaterThan(1);
  });

  it("cuts only after spaces, so words stay whole", () => {
    const pages = paginate(book, 4, lines);
    pages.flat().forEach((f) => {
      if (f.start > 0) expect(book[f.paragraph][f.start - 1]).toMatch(/\s/);
      if (f.end < book[f.paragraph].length) expect(book[f.paragraph][f.end - 1]).toMatch(/\s/);
    });
  });

  it("splits Tamil text at spaces", () => {
    const tamil = ["மழை பெய்தது இன்று காலை முதல் தொடர்ந்து பெய்தது"];
    const pages = paginate(tamil, 3, lines);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat().map((f) => tamil[0].slice(f.start, f.end)).join("")).toBe(tamil[0]);
  });

  it("still makes progress when a word is bigger than a page", () => {
    const pages = paginate(["abcdefghijklmnopqrstuvwxyz abc"], 2, lines);
    expect(pages.flat().map((f) => f.end)).toEqual([27, 30]);
  });

  it("keeps empty paragraphs and never leaves an empty page", () => {
    const pages = paginate(["a", "", "b"], 100, lines);
    expect(pages).toEqual([[{ paragraph: 0, start: 0, end: 1 }, { paragraph: 1, start: 0, end: 0 }, { paragraph: 2, start: 0, end: 1 }]]);
    expect(paginate([], 5, lines)).toEqual([]);
    paginate(book, 2, lines).forEach((page) => expect(page.length).toBeGreaterThan(0));
  });

  it("starts a new page rather than leaving a paragraph's first piece stranded", () => {
    const pages = paginate(["aaaa bbbb", "cccc dddd eeee ffff gggg hhhh"], 4, lines);
    pages.forEach((page) => expect(page.length).toBeGreaterThan(0));
    expect(pages.flat().filter((f) => f.paragraph === 1).length).toBeGreaterThan(1);
  });
});

describe("pageOf and placeOn", () => {
  const book = ["one two three", "four five six seven eight nine", "ten"];
  const pages = paginate(book, 3, lines);

  it("finds the page that holds a paragraph, and the piece that holds an offset", () => {
    expect(pageOf(pages, 0)).toBe(0);
    const pieces = pages.flat().filter((f) => f.paragraph === 1);
    expect(pieces.length).toBeGreaterThan(1);
    const second = pieces[1];
    expect(pages[pageOf(pages, 1, second.start)].some((f) => f === second)).toBe(true);
    expect(pages[pageOf(pages, 1, 0)].some((f) => f === pieces[0])).toBe(true);
  });

  it("falls back to the last page for a paragraph that is not there", () => expect(pageOf(pages, 99)).toBe(pages.length - 1));

  it("opens the same page again from a saved place", () => {
    for (const capacity of [3, 4, 6, 9]) {
      const made = paginate(["one two three", "four five six", "seven eight", "nine ten eleven", "twelve"], capacity, lines);
      made.forEach((page, i) => {
        if (page.some((f) => f.start === 0)) expect(pageOf(made, placeOn(page))).toBe(i);
      });
    }
  });

  it("keeps a heading with the text after it", () => {
    const text = ["aaaa bbbb cccc", "Title", "dddd eeee ffff gggg"];
    const made = paginate(text, 6, lines, (p) => p === 1);
    made.slice(0, -1).forEach((page) => expect(page.at(-1)!.paragraph).not.toBe(1));
    expect(made.flat().map((f) => text[f.paragraph].slice(f.start, f.end)).join("")).toBe(text.join(""));
    // Headings alone can fill a page without getting stuck.
    expect(paginate(["One", "Two", "Three"], 2, lines, () => true).flat()).toHaveLength(3);
  });
});
