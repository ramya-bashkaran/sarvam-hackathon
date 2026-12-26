import { describe, expect, it } from "vitest";
import { parseBook } from "@/lib/books";
import { countingUp, foldContents, frame, gapsBetween, loneNumber, splitAtNumbers } from "@/lib/books/frame";
import { isExtra } from "@/lib/books/extras";
import type { Block } from "@/lib/books/types";
import { column, file, placedPdf, type Placed } from "./fixtures";

const LONG = "The river ran slowly past the old mill and nobody in the village";
const prose = (top = 520, n = 30) => column([...Array(n - 1).fill(LONG), "remembered who had built it."], 40, top);
const open = async (pages: Placed[][]) => parseBook(file("test book.pdf", await placedPdf(pages)));
const words = (n: number) => `${"word ".repeat(n - 1)}end.`;
const h = (text: string): Block => ({ text, style: "heading" });

describe("Chapters headed only by a number", () => {
  it("reads numbers in digits, Roman numerals and words", () => {
    expect(["4", "- 12 -", "IV", "xxi", "XL", "ONE", "Twenty-Two", "thirty"].map(loneNumber)).toEqual([4, 12, 4, 21, 40, 1, 22, 30]);
    expect(["4 boats", "mix", "", "Wednesday", "1850", "one day"].map(loneNumber)).toEqual([null, null, null, null, null, null]);
  });

  it("keeps the numbers at the top of chapters and drops the page numbers", async () => {
    const pages = [1, 2, 3, 4].flatMap((n) => [0, 1, 2].map((page): Placed[] => [
      ...(page === 0 ? [{ text: String(n), x: 195, y: 560 }] : []), ...prose(), { text: String((n - 1) * 3 + page + 7), x: 195, y: 20, size: 9 },
    ]));
    const book = await open(pages);
    expect(book.chapters.map((c) => c.title)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3", "Chapter 4"]);
    expect(book.chapters.flatMap((c) => c.paragraphs).join(" ")).not.toMatch(/\d/);
  });

  it("never takes page numbers for chapters, even when some pages have none", async () => {
    let number = 0;
    const pages = Array.from({ length: 14 }, (_, i): Placed[] => [...prose(), ...(i % 4 === 3 ? [] : [{ text: String(++number), x: 195, y: 20, size: 9 }])]);
    const book = await open(pages);
    expect(book.chapters.every((c) => !/^Chapter/.test(c.title))).toBe(true);
  });

  it("starts at chapter 1 when only its number is missing, and uses a name under the number", () => {
    const found = splitAtNumbers([words(400), h("2"), h("The Bridge"), words(300), h("3"), words(300), h("4"), words(300)]);
    expect(found?.map((c) => c.title)).toEqual(["Chapter 1", "Chapter 2: The Bridge", "Chapter 3", "Chapter 4"]);
  });

  it("starts counting again in each part, and copes with one missing number", () => {
    const at = (values: number[]) => values.map((value, i) => ({ value, at: i * 200 }));
    expect(countingUp(at([1, 2, 3, 1, 2, 3, 4]), (c) => gapsBetween(c) >= 120).map((c) => c.value)).toEqual([1, 2, 3, 1, 2, 3, 4]);
    expect(countingUp(at([1, 2, 4, 5]), () => true).map((c) => c.value)).toEqual([1, 2, 4, 5]);
    expect(countingUp(at([40, 7, 12]), () => true)).toEqual([]);
  });

  it("ignores numbers that stand close together, such as a table", () => {
    expect(splitAtNumbers([h("1"), words(5), h("2"), words(5), h("3"), words(5)])).toBeNull();
  });
});

describe("Contents pages", () => {
  const chapter = (title: string, n: number) => ({ title, paragraphs: [words(n)] });
  it("folds a contents page that looks like chapters into the front of the book", () => {
    const book = foldContents([chapter("Opening", 5), chapter("INTRODUCTION", 12), chapter("PROLOGUE", 20), chapter("EPILOGUE", 900), chapter("Prologue", 300), chapter("Part One", 9000), chapter("Epilogue", 2000)]);
    expect(book.map((c) => c.title)).toEqual(["Before the book", "Prologue", "Part One", "Epilogue"]);
    expect(book[0].paragraphs).toContainEqual(h("EPILOGUE"));
  });
  it("leaves short chapters and books in parts alone", () => {
    const numbered = [1, 2, 3, 10, 20].map((n) => chapter(`Chapter ${n}`, 30));
    expect(foldContents(numbered)).toEqual(numbered);
    const parts = ["One", "Two"].flatMap((p) => [chapter(`Part ${p}`, 20), chapter("Chapter 1", 2000), chapter("Chapter 2", 2000)]);
    expect(foldContents(parts)).toEqual(parts);
  });
});

describe("Pages around the story", () => {
  it("moves title pages and adverts out of the first and last chapters", () => {
    const book = frame([
      { title: "Opening", paragraphs: ["A Title"] }, { title: "Copyright", paragraphs: [words(50)] },
      { title: "Chapter 1", paragraphs: [words(300)] },
      { title: "Epilogue", paragraphs: [words(300), h("ABOUT THE AUTHOR"), words(40), h("Credits"), "Cover by A."] },
    ]);
    expect(book.map((c) => c.title)).toEqual(["Before the book", "Chapter 1", "Epilogue", "After the book"]);
    expect(book[2].paragraphs).toHaveLength(1);
    expect(book.every((c) => isExtra(c.title) === /book$/.test(c.title))).toBe(true);
  });
  it("keeps real chapters, and never leaves a book empty", () => {
    expect(["Introduction", "Prologue", "The Index Card", "Indexing the sea", "Contents of the box", "அத்தியாயம் 1"].some(isExtra)).toBe(false);
    const only = [{ title: "Contents", paragraphs: [words(50)] }];
    expect(frame(only)).toEqual(only);
  });
});

describe("Scenes that open in small capitals", () => {
  it("keeps the first line and the rest of the paragraph together", async () => {
    const book = await open([[
      { text: "THE BOY HAD BEEN WALKING BY THE WATER for almost a", x: 40, y: 540, size: 9 },
      ...column(["month, and he could see that the boats were not", "coming back before the rain."], 40, 525),
      { text: "“ARE YOU THERE?” HE ASKED THE KEEPER OF THE lamp", x: 40, y: 470, size: 9 },
      ...column(["Mira, who was listening at the door of the house", "and said nothing at all."], 40, 455),
      ...prose(400, 6),
    ], prose(), prose()]);
    const [first, second] = book.chapters[0].paragraphs;
    expect(first).toMatch(/^THE BOY .* almost a month, .* rain\.$/);
    expect(second).toMatch(/THE lamp Mira, .* at all\.$/);
  });
});
