import { describe, expect, it } from "vitest";
import { needsWork, sideRequest, sidesFor } from "@/lib/side";

describe("Side by side", () => {
  it("offers what makes sense for the book", () => {
    expect(sidesFor("ta")).toEqual(["en", "letters", "hi", "te", "kn"]);
    expect(sidesFor("en")).toEqual(["ta", "hi", "te", "kn"]);
    expect(sidesFor("other")).toEqual([]);
  });
  it("puts the reader's own language first", () => {
    expect(sidesFor("en", "kn")).toEqual(["kn", "ta", "hi", "te"]);
    expect(sidesFor("te", "hi")).toEqual(["hi", "letters", "en", "ta", "kn"]);
    expect(sidesFor("hi", "hi")[0]).toBe("en");
    expect(sidesFor(undefined)).toEqual([]);
  });
  it("only pays for paragraphs that need it", () => {
    expect(needsWork("The door opened.", "ta")).toBe(true);
    expect(needsWork("மழை பெய்தது", "ta")).toBe(false);
    expect(needsWork("மழை பெய்தது", "letters")).toBe(true);
    expect(needsWork("மழை பெய்தது", "hi")).toBe(true);
    expect(needsWork("बारिश हो रही थी।", "hi")).toBe(false);
    expect(needsWork("The door opened.", "letters")).toBe(false);
    expect(needsWork("* * *", "ta")).toBe(false);
    expect(needsWork("1330", "en")).toBe(false);
  });
  it("takes one page at a time", () => {
    const request = { bookId: "6b0f8a3e-52a4-4d0b-9d0c-0d5a0b0e7a11", chapter: 0, into: "ta" };
    expect(sideRequest.safeParse({ ...request, paragraphs: [0, 1] }).success).toBe(true);
    expect(sideRequest.safeParse({ ...request, paragraphs: [] }).success).toBe(false);
    expect(sideRequest.safeParse({ ...request, paragraphs: Array.from({ length: 13 }, (_, i) => i) }).success).toBe(false);
  });
});
