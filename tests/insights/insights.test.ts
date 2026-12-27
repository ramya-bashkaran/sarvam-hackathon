import { describe, expect, it } from "vitest";
import { recommend } from "@/lib/insights/recommend";
import { fill, longestStreak, monday, strengths, thisWeek, type Day } from "@/lib/insights/report";
import type { Book, LibraryItem } from "@/lib/types";

const day = (d: string, minutes = 0, active = true): Day => ({ day: d, seconds: minutes * 60, active, xp: 10 });
const december = (...dates: number[]) => dates.map((d) => day(`2026-12-${String(d).padStart(2, "0")}`));

describe("reading days", () => {
  it("start the week on Monday", () => {
    expect(monday("2026-12-28")).toBe("2026-12-28");
    expect(monday("2027-01-03")).toBe("2026-12-28");
  });
  it("find the longest streak by the same rule as the database", () => {
    expect(longestStreak([])).toBe(0);
    expect(longestStreak(december(1, 2, 3, 10, 11))).toBe(3);
    // One missed day is forgiven, but not two in the same week.
    expect(longestStreak(december(1, 2, 4, 5))).toBe(4);
    expect(longestStreak(december(1, 2, 4, 6, 7))).toBe(3);
    expect(longestStreak(december(1, 2, 5, 6))).toBe(2);
    expect(longestStreak([day("2026-12-31"), day("2027-01-01")])).toBe(2);
  });
  it("compare this week with the same days of last week", () => {
    const days = [day("2026-12-28", 10), day("2026-12-29", 5), day("2026-12-21", 8), day("2026-12-24", 60)];
    expect(thisWeek(days, "2026-12-29")).toMatchObject({ start: "2026-12-28", minutes: 15, before: 8, active: 2, xp: 20 });
  });
  it("fill in quiet days", () => {
    expect(fill(december(2), "2026-12-01", "2026-12-03").map((d) => d.active)).toEqual([false, true, false]);
  });
});

describe("quiz strengths", () => {
  it("need five answers, and put the strongest first", () => {
    const some = (type: string, right: number, asked: number) => Array.from({ length: asked }, (_, i) => ({ type, book: "One", correct: i < right }));
    const { kinds, books } = strengths([...some("truth", 3, 5), ...some("choice", 5, 6), ...some("blank", 4, 4)]);
    expect(kinds.map((k) => k.label)).toEqual(["Choosing the best answer", "True or false"]);
    expect(books).toEqual([{ label: "One", right: 12, asked: 15 }]);
  });
});

describe("the next book", () => {
  const book = (id: string, more: Partial<Book> = {}): Book => ({
    id, owner_id: null, title: id, author: "", language: "en", format: "txt", genre: "general", topics: [], reading_level: "", description: "",
    analysis_status: "done", chapter_count: 3, word_count: 30_000, created_at: "", ...more,
  });
  const item = (b: Book, more: Partial<LibraryItem> = {}): LibraryItem => ({
    user_id: "r", book_id: b.id, shelf: "reading", chapter_position: 0, paragraph: 0, furthest_chapter: 0, percent: 0, theme_override: null, added_at: "", last_opened_at: null, books: b, ...more,
  });
  const reader = { favourite_genres: [], level: "experienced" as const, language: "en" as const };
  const holmes = book("Holmes", { genre: "mystery" });
  const kural = book("Kural", { language: "ta", topics: ["wisdom", "values"] });

  it("follows favourites, by look or by topic, and says why", () => {
    expect(recommend([], [kural, holmes], { ...reader, favourite_genres: ["mystery-thriller"] })).toMatchObject({ book: { id: "Holmes" }, reason: "You like mystery and thriller." });
    expect(recommend([], [holmes, kural], { ...reader, favourite_genres: ["philosophy-psychology"] })?.book.id).toBe("Kural");
  });
  it("follows what was read before", () => {
    const poirot = item(book("Poirot", { genre: "mystery" }), { shelf: "finished", percent: 100 });
    expect(recommend([poirot], [kural, holmes], reader)?.reason).toContain("Poirot");
  });
  it("never suggests a finished book, or one already begun", () => {
    const done = item(holmes, { shelf: "finished" });
    const begun = item(kural, { percent: 30, last_opened_at: "2026-12-26" });
    expect(recommend([done, begun], [holmes, kural], reader)).toBeNull();
  });
  it("starts beginners with something short, and Tamil readers in Tamil", () => {
    const short = book("Short", { word_count: 5_000 });
    expect(recommend([], [holmes, short], { ...reader, level: "beginner" })?.book.id).toBe("Short");
    expect(recommend([], [{ ...kural, word_count: 4_000 }, holmes], { ...reader, level: "beginner" })?.book.id).toBe("Holmes");
    expect(recommend([], [holmes, kural], { ...reader, language: "ta" })?.reason).toBe("It's in Tamil.");
  });
  it("always gives a reason", () => {
    expect(recommend([], [{ ...kural, topics: [] }], reader)?.reason).toBeTruthy();
  });
  it("marks a book that's already in the library", () => {
    expect(recommend([item(holmes, { shelf: "want" })], [kural], reader)).toMatchObject({ owned: true, book: { id: "Holmes" } });
  });
});
