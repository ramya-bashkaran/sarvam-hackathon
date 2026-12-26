import { describe, expect, it, vi } from "vitest";
import { parseBook } from "@/lib/books";
import { docx, epub, file, pdf } from "./fixtures";

const failsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toMatchObject({ code });

describe("TXT", () => {
  it("joins wrapped lines, finds chapters and skips the contents list", async () => {
    const book = await parseBook(file("the_lost-kite.txt",
      "Chapter 1\n\nChapter 2\n\nChapter 1\n\nThe kite rose\nover the roofs.\n\nIt did not stop.\n\nChapter 2: Home\n\nNobody saw it land."));
    expect(book.title).toBe("the lost kite");
    expect(book.chapters).toEqual([
      { title: "Chapter 1", paragraphs: ["The kite rose over the roofs.", "It did not stop."] },
      { title: "Chapter 2: Home", paragraphs: ["Nobody saw it land."] },
    ]);
    expect(book).toMatchObject({ language: "en", format: "txt" });
  });

  it("reads Tamil text and chapter names", async () => {
    const book = await parseBook(file("kathai.txt", "அத்தியாயம் 1\n\nமழை பெய்தது. அவன் நடந்தான்.\n\nஅத்தியாயம் 2\n\nவீடு அமைதியாக இருந்தது."));
    expect(book.language).toBe("ta");
    expect(book.chapters.map((c) => c.title)).toEqual(["அத்தியாயம் 1", "அத்தியாயம் 2"]);
  });

  it("splits a book with no chapters into readable parts", async () => {
    const paragraph = Array(100).fill("word").join(" ") + ".";
    const book = await parseBook(file("plain.txt", Array(65).fill(paragraph).join("\n\n")));
    expect(book.chapters.map((c) => c.title)).toEqual(["Part 1", "Part 2", "Part 3"]);
    expect(book.chapters.flatMap((c) => c.paragraphs)).toHaveLength(65);
  });

  it("keeps ordinary sentences that begin like headings", async () => {
    const book = await parseBook(file("a.txt", "Part of him wanted to leave.\n\nBook lovers gathered outside the shop that night."));
    expect(book.chapters).toHaveLength(1);
    expect(book.chapters[0].paragraphs).toHaveLength(2);
  });

  it("removes characters the database can't store", async () => {
    const book = await parseBook(file("a.txt", "A line with a hidden\u0000 character in it."));
    expect(book.chapters[0].paragraphs[0]).toBe("A line with a hidden character in it.");
  });
});

describe("EPUB", () => {
  it("reads Tamil chapters in order, joins split files and drops scripts", async () => {
    const book = await parseBook(file("x.epub", await epub()));
    expect(book).toMatchObject({ title: "கடல் கதை", author: "Asha Rao", language: "ta" });
    expect(book.chapters).toEqual([
      { title: "முதல் அத்தியாயம்", paragraphs: ["கடல் அமைதியாக இருந்தது.", "அலைகள் மெதுவாக வந்தன."] },
      { title: "இரண்டாம் அத்தியாயம்", paragraphs: ["படகு திரும்பியது.", "அவள் சிரித்தாள்."] },
    ]);
  });
  it("explains copy protection", async () => failsWith(parseBook(file("x.epub", await epub({ locked: true }))), "locked"));
});

describe("DOCX", () => {
  it("uses headings as chapters", async () => {
    const book = await parseBook(file("x.docx", await docx([
      { text: "Soil", heading: true }, { text: "Good soil holds water and air." },
      { text: "Seeds", heading: true }, { text: "Seeds need warmth to begin." },
    ])));
    expect(book).toMatchObject({ title: "Garden Notes", author: "Bala" });
    expect(book.chapters.map((c) => c.title)).toEqual(["Soil", "Seeds"]);
  });
  it("finds typed chapter names when there are no heading styles", async () => {
    const book = await parseBook(file("x.docx", await docx([{ text: "Chapter One" }, { text: "It began with rain." }, { text: "Chapter Two" }, { text: "It ended with sun." }])));
    expect(book.chapters.map((c) => c.title)).toEqual(["Chapter One", "Chapter Two"]);
  });
  it("explains a password-protected file", async () =>
    failsWith(parseBook(file("x.docx", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))), "locked"));
});

describe("PDF", () => {
  it("rebuilds paragraphs, joins page breaks and drops headers and page numbers", async () => {
    const book = await parseBook(file("x.pdf", await pdf([
      ["Chapter 1", "", "The orchard had been quiet for a long and", "wonder-", "ful year before the visitors came.", "", "Nobody minded at all, and the trees went on"],
      ["growing in the heat of the afternoon.", "", "Then the gate opened with a sound like a bell."],
      ["Chapter 2", "", "They came in twos and threes with baskets."],
      ["The baskets were empty when they arrived here."],
    ], { header: "The Quiet Orchard" })));
    expect(book).toMatchObject({ title: "The Quiet Orchard", author: "M. Test" });
    expect(book.chapters).toEqual([
      { title: "Chapter 1", paragraphs: [
        "The orchard had been quiet for a long and wonderful year before the visitors came.",
        "Nobody minded at all, and the trees went on growing in the heat of the afternoon.",
        "Then the gate opened with a sound like a bell.",
      ] },
      { title: "Chapter 2", paragraphs: ["They came in twos and threes with baskets.", "The baskets were empty when they arrived here."] },
    ]);
  });
  it("explains a scanned PDF", async () => failsWith(parseBook(file("x.pdf", await pdf([[""], [""]]))), "scanned"));
  it("explains a damaged PDF", async () => failsWith(parseBook(file("x.pdf", "%PDF-1.7 not really")), "unreadable"));
});

describe("Files Readora can't use", () => {
  it.each([
    ["photo.png", "x", "unsupported"], ["a.txt", "", "empty"], ["a.txt", " \n ", "empty"],
    ["a.epub", "not a zip", "unreadable"], ["a.docx", "not a zip", "unreadable"],
    ["a.txt", "\ue001\ue002\ue003 ".repeat(20), "unreadable"],
  ])("%s %#", (name, data, code) => failsWith(parseBook(file(name, data)), code));

  it("refuses very large files before reading them", async () => {
    const arrayBuffer = vi.fn();
    await failsWith(parseBook({ name: "a.pdf", size: 31 * 1024 * 1024, arrayBuffer }), "too_big");
    expect(arrayBuffer).not.toHaveBeenCalled();
  });
});
