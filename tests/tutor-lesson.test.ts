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
});
