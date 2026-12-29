import { describe, expect, it } from "vitest";
import { lessonBlocks } from "@/lib/tutor/lesson";

const shown = (answer: string) => lessonBlocks(answer).map((b) => `${b.kind}:${b.mark ?? ""}${b.parts.map((p) => (p.bold ? `<${p.text}>` : p.text)).join("")}`);

describe("Professor Bee's lessons", () => {
  it("turns marks into headings, lists and bold words", () => {
    expect(shown("**1. The big idea**\nLight is a **mix** of colours.\n\n### Why?\n- Blue scatters\n2. Red doesn't\n---")).toEqual([
      "heading:1. The big idea", "text:Light is a <mix> of colours.", "heading:Why?", "item:•Blue scatters", "item:2.Red doesn't",
    ]);
  });
  it("never shows half a mark while the answer arrives", () => {
    expect(shown("Light is a **mi")).toEqual(["text:Light is a mi"]);
    expect(shown("**")).toEqual([]);
  });
  it("leaves ordinary sentences, sums and Tamil alone", () => {
    expect(shown("2 * 3 = 6\nமின்னல் ஒரு **மின்சாரம்**.")).toEqual(["text:2 * 3 = 6", "text:மின்னல் ஒரு <மின்சாரம்>."]);
  });
  it("keeps the shape of diagrams, tables and code", () => {
    expect(shown("Look:\n```\nSun --> Air\n         |\n       Eye\n```\nDone.")).toEqual(["text:Look:", "drawn:Sun --> Air\n         |\n       Eye", "text:Done."]);
    expect(shown("Sun ---> Air\n         |\n         v\n        Blue\n\nSo the sky is blue.")).toEqual(["drawn:Sun ---> Air\n         |\n         v\n        Blue", "text:So the sky is blue."]);
    expect(shown("| Colour | **Wave** |\n|---|---|\n| Blue | short |")).toEqual(["drawn:| Colour | Wave |\n|---|---|\n| Blue | short |"]);
    // Still arriving, so the closing marks aren't there yet.
    expect(shown("```\na -> b")).toEqual(["drawn:a -> b"]);
  });
});
