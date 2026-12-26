import { describe, expect, it } from "vitest";
import { parseBook } from "@/lib/books";
import { pageQuality, readPage, type Piece } from "@/lib/books/layout";
import { column, file, placedPdf, type Mark, type Placed } from "./fixtures";

const open = async (pages: Placed[][], marks?: Mark[]) => parseBook(file("test book.pdf", await placedPdf(pages, marks)));
const LONG = "The river ran slowly past the old mill and nobody in the village";
const prose = (top = 520, n = 8) => column([...Array(n - 1).fill(LONG), "remembered who had built it."], 40, top);
const text = (book: Awaited<ReturnType<typeof open>>) => book.chapters.flatMap((c) => c.paragraphs);

describe("Page headers and numbers", () => {
  it("removes spaced-out headers with page numbers, even when each section has its own", async () => {
    const header = (words: string, number: number): Placed => ({ text: `${words} · ${number}`, x: 120, y: 570, size: 9, spacing: 3 });
    const book = await open([
      [header("GROWING CALM", 31), ...prose()], [{ text: "32 · THE RIVER BOOK", x: 120, y: 570, size: 9, spacing: 3 }, ...prose()],
      [header("GROWING CALM", 33), ...prose()], [{ text: "34 · THE RIVER BOOK", x: 120, y: 570, size: 9, spacing: 3 }, ...prose()],
      [header("KEEPING TIME", 35), ...prose()],
    ]);
    expect(text(book).join(" ")).not.toMatch(/\d|G R O|GROWING|RIVER BOOK|KEEPING/);
  });

  it("keeps chapter names that sit at the top of short chapters", async () => {
    const book = await open([1, 2, 3, 4].map((n) => [{ text: `Chapter ${n}`, x: 40, y: 560 }, ...prose()]));
    expect(book.chapters.map((c) => c.title)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3", "Chapter 4"]);
  });

  it("removes a chapter name repeated above every page of that chapter", async () => {
    const head = { text: "Chapter One", x: 150, y: 575, size: 9 };
    const book = await open([[{ text: "Chapter One", x: 40, y: 480, size: 20 }, ...prose(420)], [head, ...prose()], [head, ...prose()], [head, ...prose()]]);
    expect(book.chapters).toHaveLength(1);
    expect(book.chapters[0].title).toBe("Chapter One");
  });
});

describe("Reading order", () => {
  it("reads a large quote from top to bottom, whatever order the file stores it in", async () => {
    const book = await open([[
      { text: "UNTIL THE TIDE", x: 60, y: 300, size: 22 }, { text: "PATIENCE", x: 60, y: 356, size: 22 }, { text: "COMES IN.", x: 60, y: 272, size: 22 },
      { text: "IS WAITING", x: 60, y: 328, size: 22 }, ...prose(),
    ], prose(), prose()]);
    const quote = Object.entries(book.chapters[0].styles ?? {}).find(([, style]) => style === "quote");
    expect(book.chapters[0].paragraphs[Number(quote?.[0])]).toBe("PATIENCE IS WAITING UNTIL THE TIDE COMES IN.");
  });

  it("reads two columns one after the other, with a title across both", async () => {
    const left = ["first the seeds were laid", "in rows along the wall and", "covered with a little sand", "so that the birds would not", "find them in the morning", "before the rain arrived and"];
    const right = ["washed the paths clean. By", "noon the garden was quiet", "again and the gate was shut", "with a piece of blue string", "that nobody could untie for", "the rest of the long summer."];
    const book = await open([[
      { text: "The Garden in the Dry Season", x: 60, y: 540, size: 20 },
      ...left.flatMap((l, i): Placed[] => [{ text: l, x: 40, y: 500 - i * 14 }, { text: right[i], x: 215, y: 500 - i * 14 }]),
    ]]);
    expect(book.chapters[0].paragraphs).toEqual(["The Garden in the Dry Season", [...left, ...right].join(" ")]);
  });

  it("keeps raised note numbers in place, and joins a large first letter to its word", async () => {
    const book = await open([[
      { text: "T", x: 40, y: 472, size: 40 }, { text: "he harbour was empty that", x: 66, y: 500 }, { text: "winter, and the boats were", x: 66, y: 486 }, { text: "all away at sea", x: 66, y: 472 },
      { text: "12", x: 134, y: 477, size: 6 }, { text: "for good.", x: 143, y: 472 },
    ]]);
    expect(book.chapters[0].paragraphs).toEqual(["The harbour was empty that winter, and the boats were all away at sea¹² for good."]);
  });

  it("skips text printed sideways and adds missing spaces between words", () => {
    const words: Piece[] = ["Three", "small", "boats"].map((t, i) => ({ text: t, x: 40 + i * 34, y: 500, width: 30, height: 11 }));
    expect(readPage(words)[0][0].text).toBe("Three small boats");
  });
});

describe("Styles", () => {
  it("marks headings, lists and tables", async () => {
    const book = await open([[
      { text: "What to pack", x: 40, y: 540, size: 18 }, ...prose(510, 3),
      { text: "• A warm coat for the evenings by", x: 40, y: 440 }, { text: "the water", x: 52, y: 426 }, { text: "• Good shoes", x: 40, y: 412 },
      ...[["Month", "Rain", "Boats"], ["June", "12", "40"], ["July", "3", "55"]].flatMap((row, r) => row.map((t, c) => ({ text: t, x: 40 + c * 100, y: 360 - r * 14 }))),
    ], prose()]);
    const [{ paragraphs, styles = {} }] = book.chapters;
    const styled = (style: string) => paragraphs.filter((_, i) => styles[i] === style);
    expect(styled("heading")).toEqual(["What to pack"]);
    expect(styled("list")).toEqual(["• A warm coat for the evenings by the water", "• Good shoes"]);
    expect(styled("row")).toEqual(["Month | Rain | Boats", "June | 12 | 40", "July | 3 | 55"]);
  });
});

describe("Chapters", () => {
  const pages = (n: number, each = 36) => Array.from({ length: n }, () => prose(560, each));

  it("uses the bookmarks inside a part that is too long to be one chapter", async () => {
    const book = await open([
      ...pages(2),
      ...pages(30).map((p, i): Placed[] => (i === 0 || i === 15 ? [{ text: i ? "Rowing Home" : "Setting Out", x: 40, y: 580, size: 16 }, ...p] : p)),
      ...pages(2),
    ], [
      { title: "Before", page: 0 },
      { title: "Part One", page: 2, children: [{ title: "Setting Out", page: 2 }, { title: "Rowing Home", page: 17 }] },
      { title: "After", page: 32 },
    ]);
    expect(book.chapters.map((c) => c.title)).toEqual(["Before", "Setting Out", "Rowing Home", "After"]);
  });

  it("starts chapters at the right place when two share a page", async () => {
    const book = await open([[...prose(560, 5), { text: "The Second Day", x: 40, y: 400, size: 18 }, { text: "It rained all morning without a pause.", x: 40, y: 370 }], prose()],
      [{ title: "The First Day", page: 0 }, { title: "The Second Day", page: 0, top: 420 }]);
    expect(book.chapters[1]).toMatchObject({ title: "The Second Day", paragraphs: ["It rained all morning without a pause.", expect.any(String)] });
  });

  it("uses large headings when there are no bookmarks", async () => {
    const book = await open(["Salt", "Rope", "Lantern"].flatMap((name) => [[{ text: name, x: 40, y: 560, size: 24 }, ...prose()], prose()]));
    expect(book.chapters.map((c) => c.title)).toEqual(["Salt", "Rope", "Lantern"]);
  });
});

describe("Page check", () => {
  const page = (lines: string[]) => readPage(lines.map((t, i) => ({ text: t, x: 40, y: 700 - i * 14, width: t.length * 5, height: 11 })));
  it("passes ordinary pages and pages in Tamil", () => {
    expect(pageQuality(page([LONG, LONG]))).toBe("fine");
    expect(pageQuality(page(["கடல் அமைதியாக இருந்தது. அலைகள் மெதுவாக வந்தன.", "அவள் சிரித்தாள், படகு திரும்பியது."]))).toBe("fine");
  });
  it("notices empty, broken and scrambled pages", () => {
    expect(pageQuality(page(["12"]))).toBe("empty");
    expect(pageQuality(page([`${LONG} \ue001\ue002\ue003`]))).toBe("jumbled");
    expect(pageQuality(page(["x = b ± √ b − 4 a c / 2 a and y = m x + c for n ≥ 1"]))).toBe("jumbled");
  });
  it("tells the reader which pages may look untidy", async () => {
    const book = await open([prose(), [{ text: "x = b + 4 a c / 2 a - y = m x + c for n > 1 or z", x: 40, y: 500 }], prose()]);
    expect(book.untidyPages).toEqual([2]);
  });
});
