import { describe, expect, it } from "vitest";
import { clipAt, clipsOf, placeIn } from "@/lib/narrate";

const long = Array.from({ length: 40 }, (_, i) => `This is sentence number ${i}, and it says a little more.`).join(" ");

describe("Splitting a chapter to read it aloud", () => {
  it("joins short lines and skips ones with nothing to say", () => {
    const clips = clipsOf(["A Tale", "“Go,” she said.", "* * *", "“Now?”"]);
    expect(clips).toHaveLength(1);
    expect(clips[0].parts.map((p) => p.paragraph)).toEqual([0, 1, 3]);
    for (const part of clips[0].parts) expect(clips[0].text.slice(part.at)).toMatch(/^(A Tale|“Go|“Now)/);
  });
  it("cuts long paragraphs between sentences and loses nothing", () => {
    const clips = clipsOf([long]);
    expect(clips.length).toBeGreaterThan(2);
    expect(clips.map((c) => c.text).join("")).toBe(long);
    for (const clip of clips.slice(0, -1)) expect(clip.text.trimEnd()).toMatch(/\.$/);
  });
  it("stays within Sarvam's limit, even with no spaces at all", () => {
    for (const text of ["x".repeat(9000), "word ".repeat(2000), "அஆ ".repeat(3000)]) for (const clip of clipsOf([text, text])) expect(clip.text.length).toBeLessThanOrEqual(clip.language === "ta" ? 260 : 320);
  });
  it("cuts a very long sentence at a comma", () => {
    const clips = clipsOf([`${"He walked past the old mill, and he waited there a while, ".repeat(12)}and went home.`]);
    for (const clip of clips.slice(0, -1)) expect(clip.text.trimEnd()).toMatch(/,$/);
  });
  it("gives Tamil and English their own voices", () => {
    expect(clipsOf(["அன்பு", "Love", "அறம்"]).map((c) => c.language)).toEqual(["ta", "en", "ta"]);
  });
  it("doesn't read out marks, and keeps letters in place", () => {
    const [clip] = clipsOf(["She was _very_ sure."]);
    expect(clip.text).toBe("She was  very  sure.");
  });
  it("copes with an empty chapter", () => expect(clipsOf(["", "***"])).toEqual([]));
});

describe("Following the voice", () => {
  const text = ["One two three.", "Four five six.", long];
  const clips = clipsOf(text);
  it("moves through the paragraphs of a clip", () => {
    const clips = clipsOf(text.slice(0, 2));
    expect(placeIn(clips[0], 0)).toEqual({ paragraph: 0, offset: 0 });
    expect(placeIn(clips[0], 0.75).paragraph).toBe(1);
    expect(placeIn(clips[0], 1)).toEqual({ paragraph: 1, offset: 13 });
  });
  it("finds the clip for any place, and comes back to the same place", () => {
    for (const [paragraph, offset] of [[0, 0], [1, 0], [2, 0], [2, 900], [2, long.length - 1]]) {
      const { clip, played } = clipAt(clips, paragraph, offset);
      const place = placeIn(clips[clip], played);
      expect(place.paragraph).toBe(paragraph);
      expect(Math.abs(place.offset - offset)).toBeLessThanOrEqual(1);
    }
  });
  it("skips forward from a line with nothing to say, and starts again after the last one", () => {
    const some = clipsOf(["***", "Hello.", "***"]);
    expect(clipAt(some, 0)).toEqual({ clip: 0, played: 0 });
    expect(clipAt(some, 2)).toEqual({ clip: 0, played: 0 });
  });
});
