import { afterEach, describe, expect, it } from "vitest";
import { inOrder, passageLang, percentRead, pickedText, segments } from "@/lib/reader";

const mark = (id: string, start_offset: number, end_offset: number) => ({ id, kind: "highlight" as const, note: "", start_offset, end_offset });

describe("segments", () => {
  it("leaves plain text alone", () => expect(segments("hello", [])).toEqual([{ text: "hello" }]));
  it("splits around highlights and never loses text", () => {
    const parts = segments("மழை பெய்தது இன்று", [mark("a", 0, 3), mark("b", 2, 8)]);
    expect(parts.map((p) => p.text).join("")).toBe("மழை பெய்தது இன்று");
    expect(parts.map((p) => p.annotation?.id)).toEqual(["a", "b", "b", undefined]);
  });
  it("ignores ranges outside the text", () => expect(segments("hi", [mark("a", 5, 9)])).toEqual([{ text: "hi" }]));
});

describe("percentRead", () => {
  it.each([[0, 0, 10, 4, 0], [1, 0, 10, 4, 25], [3, 9, 10, 4, 100], [0, 0, 1, 1, 100], [0, 0, 0, 0, 0]])(
    "chapter %i paragraph %i of %i, %i chapters", (c, p, n, total, expected) => expect(percentRead(c, p, n, total)).toBe(expected));
});

describe("pickedText", () => {
  afterEach(() => document.body.replaceChildren());
  it("finds places across paragraphs and existing highlights", () => {
    document.body.innerHTML = `<div id="r"><p data-p="0">One <mark>two</mark> three</p><p data-p="1">Four five</p><p data-p="2">Six</p></div>`;
    const root = document.getElementById("r")!;
    const selection = document.getSelection()!;
    const [first, second] = root.querySelectorAll("p");
    selection.setBaseAndExtent(first.lastChild!, 1, second.firstChild!, 4);
    expect(pickedText(root, selection)).toEqual([
      { paragraph: 0, start: 8, end: 13, quote: "three" },
      { paragraph: 1, start: 0, end: 4, quote: "Four" },
    ]);
  });
});

describe("a paragraph split over two pages", () => {
  const text = "one two three four";
  const note = { id: "n", kind: "highlight" as const, note: "", start_offset: 4, end_offset: 13 };

  it("shows a highlight's own part on each page", () => {
    expect(segments(text.slice(0, 8), [note], 0).filter((s) => s.annotation).map((s) => s.text)).toEqual(["two "]);
    expect(segments(text.slice(8), [note], 8).filter((s) => s.annotation).map((s) => s.text)).toEqual(["three"]);
  });

  it("joins a selection over both pages, counted from the paragraph's start", () => {
    document.body.innerHTML = `<div id="r"><p data-p="3">one two </p><p data-p="3" data-from="8">three four</p></div>`;
    const root = document.getElementById("r")!;
    const [left, right] = root.querySelectorAll("p");
    document.getSelection()!.setBaseAndExtent(left.firstChild!, 4, right.firstChild!, 5);
    expect(pickedText(root, document.getSelection())).toEqual([{ paragraph: 3, start: 4, end: 13, quote: "two three" }]);
  });
});

describe("passageLang", () => {
  it("marks only paragraphs with no Tamil in a Tamil book as English", () => {
    expect(passageLang("ta", "Kural 71")).toBe("en");
    expect(passageLang("ta", "அன்பு (love)")).toBeUndefined();
    expect(passageLang("en", "love")).toBeUndefined();
  });
});

describe("inOrder", () => {
  const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

  it("finishes a slow save before starting the next one", async () => {
    const queue = inOrder();
    const place: string[] = [];
    void queue(async () => { await wait(20); place.push("chapter 2"); });
    await queue(async () => { place.push("chapter 3"); });
    expect(place).toEqual(["chapter 2", "chapter 3"]);
  });

  it("carries on after a save fails", async () => {
    const queue = inOrder();
    const place: string[] = [];
    void queue(async () => { throw new Error("offline"); });
    await queue(async () => { place.push("chapter 3"); });
    expect(place).toEqual(["chapter 3"]);
  });
});
