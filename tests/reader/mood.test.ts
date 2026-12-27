import { describe, expect, it } from "vitest";
import { contrast, moodAt, moodPaper, MOODS, moodsFrom, scenesOf, sceneText } from "@/lib/mood";
import { THEMES, THEME_KEYS } from "@/lib/themes";

describe("Finding scenes", () => {
  const paragraphs = Array.from({ length: 30 }, (_, i) => `Paragraph ${i}. ${"The rain fell on the harbour. ".repeat(10)}`);
  it("makes scenes of a page or so, in order, starting at the top", () => {
    const starts = scenesOf(paragraphs);
    expect(starts[0]).toBe(0);
    expect(starts.length).toBeGreaterThan(4);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });
  it("never asks too much at once, however long the chapter", () => {
    const long = Array.from({ length: 4000 }, () => "The rain fell on the harbour. ".repeat(6));
    expect(scenesOf(long).length).toBeLessThanOrEqual(41);
    expect(sceneText(long, scenesOf(long)).length).toBeLessThan(62_000);
    const tamil = Array.from({ length: 900 }, () => "மழை துறைமுகத்தின் மேல் பெய்தது. ".repeat(6));
    expect(sceneText(tamil, scenesOf(tamil)).length).toBeLessThan(22_000);
  });
  it("copes with nothing to read", () => expect(scenesOf([])).toEqual([]));
  it("joins neighbours, and leaves unsure or missing answers without a colour", () => {
    const scenes = moodsFrom([0, 3, 6, 9, 12], [{ calm: 0.9, dark: 0.1 }, { calm: 0.6 }, { tense: 0.3, sad: 0.29 }, undefined, { dark: 0.8 }]);
    expect(scenes).toEqual([{ from: 0, mood: "calm" }, { from: 6, mood: null }, { from: 12, mood: "dark" }]);
    expect([0, 5, 7, 40].map((p) => moodAt(scenes, p))).toEqual(["calm", "calm", null, "dark"]);
    expect(moodAt([], 3)).toBeNull();
  });
  it("ignores answers it doesn't know", () => expect(moodsFrom([0], [{ neutral: 0.9 }])).toEqual([{ from: 0, mood: null }]));
});

describe.each(THEME_KEYS)("Mood colours in the %s look", (theme) => {
  it.each(["light", "dark"] as const)("stay readable in %s mode, and can be seen", (mode) => {
    const p = THEMES[theme][mode];
    for (const mood of MOODS) {
      const paper = moodPaper(theme, mood, mode);
      const warning = mode === "light" ? "#a51d2d" : "#ff9a9a";
      for (const text of [p.ink, p.muted, p.accent, warning]) for (const on of [paper.bg, paper.surface]) expect(contrast(text, on), `${mood}: ${text} on ${on}`).toBeGreaterThanOrEqual(4.5);
      expect(paper, mood).not.toEqual({ bg: p.bg, surface: p.surface });
    }
  });
});
