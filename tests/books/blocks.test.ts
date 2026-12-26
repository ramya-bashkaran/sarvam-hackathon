import { describe, expect, it } from "vitest";
import { chapterFromPages, parseBook, withPages } from "@/lib/books";
import { fromSarvam } from "@/lib/books/blocks";
import { file, pdf } from "./fixtures";

const block = (tag: string, text: string) => ({ tag, text });
const read = (...blocks: [string, string][]) => fromSarvam(blocks.map(([tag, text]) => block(tag, text)));
const plain = (blocks: ReturnType<typeof read>) => blocks.map(({ text, style }) => (style ? `${style}: ${text}` : text));

describe("pages read by Sarvam", () => {
  it("keeps the story and leaves out page furniture and described pictures", () => {
    expect(plain(read(
      ["header", "THE TIDE"], ["chapter-title", "One"], ["paragraph", "The sea was calm."], ["image", "A drawing of a boat."],
      ["image-caption", "The boat at noon."], ["quote", "Wait for the tide."], ["page-number", "12"], ["footer", "Press"], ["paragraph", "  "],
    ))).toEqual(["heading: One", "The sea was calm.", "The boat at noon.", "quote: Wait for the tide."]);
  });
  it("splits lists and tables into lines", () => {
    expect(plain(read(["unordered-list", "- Rope\n* Lamp"], ["ordered-list", "1. Go\n2. Stay"], ["table", "<table><tr><th>Day</th><th>Tide</th></tr><tr><td>1</td><td>High</td></tr></table>"])))
      .toEqual(["list: • Rope", "list: • Lamp", "list: 1. Go", "list: 2. Stay", "row: Day | Tide", "row: 1 | High"]);
  });
  it("joins lines and broken words, and reads unknown kinds as ordinary text", () => {
    expect(plain(read(["something-new", "The har-\nbour was\nquiet."]))).toEqual(["The harbour was quiet."]);
  });
  it("lets no markup through, and keeps real symbols", () => {
    expect(plain(read(["paragraph", "Hi <img src=x onerror=alert(1)><b>there</b> &amp; you"], ["paragraph", "a < b and c > d"]))).toEqual(["Hi there & you", "a < b and c > d"]);
  });
  it("keeps Tamil as it is", () => {
    expect(plain(read(["paragraph", "கடல் அமைதியாக இருந்தது."]))).toEqual(["கடல் அமைதியாக இருந்தது."]);
  });
});

describe("putting pages back", () => {
  const lines = (n: number) => [`Page ${n} begins here with some words.`, "It goes on for a while so that it looks real.", "Then it ends."];

  it("replaces only the pages that were read, in place", async () => {
    const book = await parseBook(file("x.pdf", await pdf([1, 2, 3].map(lines))));
    const next = await withPages(book.pdf!, new Map([[2, read(["paragraph", "Read again by Sarvam."])]]), "x.pdf", [2, 3]);
    const text = next.chapters.flatMap((c) => c.paragraphs).join(" ");
    expect(text.indexOf("Page 1")).toBeLessThan(text.indexOf("Read again"));
    expect(text.indexOf("Read again")).toBeLessThan(text.indexOf("Page 3"));
    expect(text).not.toContain("Page 2");
    expect(next.untidyPages).toEqual([3]);
  });
  it("opens a scanned PDF once some pages are read, with chapters from the titles", async () => {
    const error = await parseBook(file("scan.pdf", await pdf([[""], [""], [""], [""]]))).catch((e) => e);
    expect(error.code).toBe("scanned");
    expect(error.pdf.pages).toHaveLength(4);
    const pages = [1, 2, 3].map((n) => [n, read(["chapter-title", `Chapter ${n}`], ["paragraph", `Words of chapter ${n} are here.`])] as const);
    const book = await withPages(error.pdf, new Map(pages), "scan.pdf");
    expect(book.chapters.map((c) => c.title)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3"]);
  });
  it("makes one chapter from photographs, joined across pages", async () => {
    const book = await chapterFromPages([read(["chapter-title", "The Tide"], ["paragraph", "The sea came"]), read(["paragraph", "in slowly that night."])], "Chapter 1");
    expect(book.format).toBe("photo");
    expect(book.chapters).toEqual([{ title: "The Tide", paragraphs: ["The sea came in slowly that night."] }]);
    expect((await chapterFromPages([read(["paragraph", "Only a page of ordinary text."])], "Chapter 4")).chapters[0].title).toBe("Chapter 4");
  });
});
