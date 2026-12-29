import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BEFORE, isExtra } from "@/lib/books/extras";
import type { ParsedChapter } from "@/lib/books/types";
import { firstBooks } from "@/lib/library";
import { THEME_KEYS } from "@/lib/themes";
import type { Book } from "@/lib/types";

interface Ready { id: string; slug: string; genre: string; chapters: ParsedChapter[] }
const folder = "supabase/ready-books/";
const books = readdirSync(folder).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(folder + f, "utf8")) as Ready);

describe("Ready books", () => {
  it("has a book for every look", () => {
    expect(THEME_KEYS.filter((key) => !books.some((b) => b.genre === key))).toEqual([]);
    expect(new Set(books.map((b) => b.id)).size).toBe(books.length);
  });
  it("starts a new reader with a few: favourites first, then the shortest", () => {
    const shelf = ["mystery", "horror", "general", "romance", "children"].map((genre) => ({ genre }) as Book);
    expect(firstBooks(shelf, ["children"], 3).map((b) => b.genre)).toEqual(["children", "mystery", "horror"]);
    const twice = ["general", "general", "scifi"].map((genre) => ({ genre }) as Book);
    expect(firstBooks(twice, []).map((b) => b.genre)).toEqual(["general", "scifi", "general"]);
  });
  it.each(books.map((b) => [b.slug, b] as const))("%s is clean and complete", (_, book) => {
    const text = book.chapters.flatMap((c) => c.paragraphs);
    expect(THEME_KEYS).toContain(book.genre);
    expect(book.chapters[0].title).toBe(BEFORE);
    expect(book.chapters.slice(1).some((c) => isExtra(c.title))).toBe(false);
    // Long enough for a quiz, a talk and a podcast.
    for (const chapter of book.chapters.slice(1)) expect(chapter.paragraphs.join(" ").length).toBeGreaterThan(400);
    // No leftovers from the source files, and no unassigned or misplaced letters.
    expect(text.filter((p) => /Gutenberg|\[|_|\*|\p{Cn}|(^|\s)\p{M}/u.test(p) || p !== p.trim() || !p)).toEqual([]);
  });
  it("has 100 couplets of two lines, each with its verse and meaning", () => {
    const kural = books.find((b) => b.slug === "thirukkural")!.chapters.slice(1);
    expect(kural).toHaveLength(10);
    for (const { paragraphs } of kural) {
      expect(paragraphs).toHaveLength(40);
      for (let i = 0; i < 40; i += 4) {
        expect(paragraphs[i]).toMatch(/^குறள் \d+$/);
        expect(paragraphs[i + 1].split("\n")).toHaveLength(2);
        expect(paragraphs[i + 1]).toMatch(/^[\p{Script=Tamil}\s.?]+$/u);
        expect(paragraphs[i + 2].split("\n")).toHaveLength(2);
        expect(paragraphs[i + 3]).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
});
