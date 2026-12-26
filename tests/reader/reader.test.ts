import { afterEach, describe, expect, it } from "vitest";
import { percentRead, pickedText, segments } from "@/lib/reader";

const mark = (id: string, start_offset: number, end_offset: number) => ({ id, kind: "highlight" as const, note: "", start_offset, end_offset });

describe("segments", () => {
  it("leaves plain text alone", () => expect(segments("hello", [])).toEqual([{ text: "hello" }]));
  it("splits around highlights and never loses text", () => {
    const parts = segments("மழை பெய்தது இன்று", [mark("a", 0, 3), mark("b", 2, 8)]);
    expect(parts.map((p) => p.text).join("")).toBe("மழை பெய்தது இன்று");
    expect(parts.map((p) => p.annotation?.id)).toEqual(["a", "b", "b", undefined]);
  });
  it("ignores ranges outside the text", () => expect(segments("hi", [mark("a", 5, 9)])).toEqual([{ text: "hi" }]));
  it("lines up paragraph offsets with a piece that starts partway in", () => {
    const paragraph = "one two three four";
    const second = paragraph.slice(8);
    expect(segments(second, [mark("a", 4, 13)], 8)).toEqual([
      { text: "three", annotation: { id: "a", kind: "highlight", note: "" } },
      { text: " four" },
    ]);
  });
  it("does not paint a highlight on a piece it does not reach", () => {
    expect(segments("three four", [mark("a", 0, 7)], 8)).toEqual([{ text: "three four" }]);
    expect(segments("one two ", [mark("a", 10, 15)], 0)).toEqual([{ text: "one two " }]);
  });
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

  it("counts from the start of the paragraph when an element shows only a piece of it", () => {
    document.body.innerHTML = `<div id="r"><p data-p="3" data-from="8">three four</p></div>`;
    const root = document.getElementById("r")!;
    const selection = document.getSelection()!;
    selection.setBaseAndExtent(root.firstChild!.firstChild!, 6, root.firstChild!.firstChild!, 10);
    expect(pickedText(root, selection)).toEqual([{ paragraph: 3, start: 14, end: 18, quote: "four" }]);
  });

  it("joins the pieces of one paragraph when a selection crosses a page turn", () => {
    document.body.innerHTML = `<div id="r"><p data-p="1">one two </p><p data-p="1" data-from="8">three four</p></div>`;
    const root = document.getElementById("r")!;
    const selection = document.getSelection()!;
    const [first, second] = root.querySelectorAll("p");
    selection.setBaseAndExtent(first.firstChild!, 4, second.firstChild!, 5);
    expect(pickedText(root, selection)).toEqual([{ paragraph: 1, start: 4, end: 13, quote: "two three" }]);
  });
});
