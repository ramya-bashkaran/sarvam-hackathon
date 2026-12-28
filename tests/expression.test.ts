// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MOODS } from "@/lib/mood";
import { READING, readingExpression, TONES } from "@/lib/sarvam/expression";
import { THEME_KEYS } from "@/lib/themes";

const all = [...Object.values(TONES), ...THEME_KEYS.flatMap((genre) => [null, ...MOODS].map((mood) => readingExpression(genre, mood)))];

describe("how a voice reads", () => {
  it("stays inside Sarvam's limits, and close enough to normal speech to follow", () => {
    expect(all.every(({ pace, temperature }) => pace >= 0.8 && pace <= 1.15 && temperature >= 0.4 && temperature <= 1)).toBe(true);
  });
  it("follows the scene in a story, but not in a study book", () => {
    expect(readingExpression("fantasy", null)).toEqual(READING.story);
    expect(readingExpression("fantasy", "sad").pace).toBeLessThan(readingExpression("fantasy", "tense").pace);
    expect(readingExpression("study", "tense")).toEqual(READING.facts);
  });
  it("has a way of reading for every mood", () => {
    expect(MOODS.every((mood) => readingExpression("romance", mood) !== READING.story)).toBe(true);
  });
});
