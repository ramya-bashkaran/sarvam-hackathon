import { describe, expect, it } from "vitest";
import { fileName, layout, wrap, type Block } from "@/lib/cards/picture";

/** Every letter is half as wide as the text is tall. */
const measure = (text: string, _: string, size: number) => text.length * size * 0.5;

describe("A card as a picture", () => {
  it("breaks lines between words, and keeps the reader's own line breaks", () => {
    expect(wrap("one two three four", 90, (t) => t.length * 10)).toEqual(["one two", "three", "four"]);
    expect(wrap("one\ntwo", 900, (t) => t.length)).toEqual(["one", "two"]);
  });
  it("cuts a word that is too long, never between a Tamil letter and its sign", () => {
    const word = "கொண்டிருக்கிறார்கள்";
    const lines = wrap(word, 5, (t) => t.length);
    expect(lines.join("")).toBe(word);
    for (const line of lines) expect(line).not.toMatch(/^\p{M}/u);
  });
  it("fits everything by making the words smaller", () => {
    const blocks: Block[] = [{ kind: "name", text: "Walls keep out spring" }, { kind: "idea", text: "Sharing what you have brings it to life. ".repeat(8).trim() }];
    const lines = layout(blocks, 900, 700, measure);
    expect(lines.at(-1)!.y + lines.at(-1)!.size).toBeLessThanOrEqual(700);
    expect(lines.map((l) => l.text).join(" ")).toBe(blocks.map((b) => b.text).join(" "));
  });
  it("ends in dots when there is far too much, and never on a lonely label", () => {
    const lines = layout([{ kind: "idea", text: "word ".repeat(900) }, { kind: "label", text: "Use it when" }, { kind: "text", text: "x" }], 900, 900, measure);
    expect(lines.at(-1)!.text).toMatch(/word…$/);
    for (const line of lines) expect(line.y + line.size).toBeLessThanOrEqual(900);
  });
  it("names the file after the card", () => {
    expect(fileName("Walls keep out spring!")).toBe("Walls-keep-out-spring.png");
    expect(fileName("அன்பின் சுவர்")).toBe("readora-card.png");
    expect(fileName("../..")).toBe("readora-card.png");
  });
});
