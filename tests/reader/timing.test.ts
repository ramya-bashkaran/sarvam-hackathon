import { describe, expect, it, vi } from "vitest";
import { clipsOf, placeAt } from "@/lib/narrate";
import { timeWords, wordAt } from "@/lib/timing";
import { wordRange } from "@/components/reader/spokenWord";

/** One word every half second. */
const heard = (words: string) => words.split(" ").map((text, i) => ({ text, start: i / 2, end: i / 2 + 0.4 }));
const read = (text: string, times: ReturnType<typeof timeWords>) => times!.map(([seconds, from, to]) => [text.slice(from, to), seconds]);

describe("Matching the voice to the book's words", () => {
  it("gives each word its time, whatever its marks and capitals", () => {
    const text = "“Go,” she said — quietly.";
    expect(read(text, timeWords(text, heard("go she said quietly")))).toEqual([["“Go,”", 0], ["she", 0.5], ["said", 1], ["quietly.", 1.5]]);
  });
  it("follows Tamil", () => {
    const text = "அவன் மெதுவாக நடந்தான்.";
    expect(read(text, timeWords(text, heard("அவன் மெதுவாக நடந்தான்")))).toEqual([["அவன்", 0], ["மெதுவாக", 0.5], ["நடந்தான்.", 1]]);
  });
  it("stays on track past a misheard name and a number written another way", () => {
    const text = "Boatswain saw three ships near the old wall";
    const times = read(text, timeWords(text, heard("Bosun saw 3 ships near the old wall")));
    expect(times.slice(-5)).toEqual([["ships", 1.5], ["near", 2], ["the", 2.5], ["old", 3], ["wall", 3.5]]);
    expect(times[2][1]).toBeGreaterThan(0.5);
    expect(times[2][1]).toBeLessThan(1.5);
  });
  it("finds the right one of two equal words, and never goes back in time", () => {
    const text = "the giant and the child and the tree";
    const times = timeWords(text, heard("the giant and the child and the tree"))!;
    expect(times.map(([s]) => s)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    const missing = timeWords(text, heard("the giant the child and tree"))!.map(([s]) => s);
    expect(missing).toEqual([...missing].sort((a, b) => a - b));
  });
  it("gives up when too little matches", () => {
    expect(timeWords("a quiet garden in the spring", heard("completely different things were heard"))).toBeNull();
    expect(timeWords("words", [])).toBeNull();
    expect(timeWords("* * *", heard("x"))).toBeNull();
  });
  it("knows which word is being said", () => {
    const times = timeWords("one two three", heard("one two three"))!;
    expect([-1, 0, 0.49, 0.5, 9].map((s) => wordAt(times, s))).toEqual([0, 0, 0, 1, 2]);
  });
  it("leads back to the word in the paragraph, also in a later part of a long one", () => {
    const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} is here.`).join(" ");
    const clips = clipsOf(["A title", long]);
    const clip = clips[1];
    for (const [, from, to] of timeWords(clip.text, heard(clip.text.trim().replace(/[.]/g, "")))!) {
      const { paragraph, offset } = placeAt(clip, from);
      expect(["A title", long][paragraph].slice(offset, offset + to - from)).toBe(clip.text.slice(from, to));
    }
  });
});

describe("Finding the word on the page", () => {
  it("looks inside highlights, and on the right one of two pages", () => {
    document.body.innerHTML = `<p data-p="3"><span>The </span><mark>gia</mark><span>nt was </span></p><p data-p="3" data-from="14"><span>very lonely.</span></p>`;
    expect(wordRange(document, 3, 4, 9)?.toString()).toBe("giant");
    expect(wordRange(document, 3, 19, 26)?.toString()).toBe("lonely.");
    expect(wordRange(document, 2, 0, 3)).toBeNull();
  });
});

vi.mock("server-only", () => ({}));
describe("Asking Sarvam when each word is said", () => {
  it("asks for words, and refuses an answer without them", async () => {
    process.env.SARVAM_API_KEY = "key";
    const { hearWords } = await import("@/lib/sarvam/listen");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ transcript: "hi", words: [{ text: "hi", start: 0.1, end: 0.3, id: 0 }] }));
    expect(await hearWords(new Blob(["x"], { type: "audio/mpeg" }), "en")).toEqual([{ text: "hi", start: 0.1, end: 0.3 }]);
    const form = fetchMock.mock.calls[0][1]!.body as FormData;
    expect([form.get("model"), form.get("timestamp_granularity"), form.get("language_code")]).toEqual(["saaras:v4", "word", "en-IN"]);
    fetchMock.mockResolvedValueOnce(Response.json({ transcript: "hi" }));
    await expect(hearWords(new Blob(["x"]), "en")).rejects.toThrow();
  });
});
