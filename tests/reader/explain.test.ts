import { describe, expect, it } from "vitest";
import { explainRequest, markFrom, readExplained, weakest, type MarkedIdea } from "@/lib/explain";

const idea = (mark: MarkedIdea["mark"], name: string): MarkedIdea => ({ idea: name, mark, paragraph: 1 });

describe("Marking an explanation", () => {
  it("follows Sarvam when it is sure", () => {
    expect(markFrom({ "0": 0.02, "1": 0.1, "2": 0.88 })).toBe("clear");
    expect(markFrom({ "0": 0.9, "1": 0.08, "2": 0.02 })).toBe("missed");
    expect(markFrom({ "0": 0.1, "1": 0.8, "2": 0.1 })).toBe("partly");
  });
  it("never says an idea was missed when Sarvam isn't sure, or didn't answer", () => {
    expect(markFrom({ "0": 0.45, "1": 0.3, "2": 0.25 })).toBe("partly");
    expect(markFrom(undefined)).toBe("partly");
    expect(markFrom({})).toBe("partly");
  });
  it("helps with a missed idea first, then one half there", () => {
    expect(weakest([idea("clear", "a"), idea("partly", "b"), idea("missed", "c")])?.idea).toBe("c");
    expect(weakest([idea("clear", "a"), idea("partly", "b")])?.idea).toBe("b");
    expect(weakest([idea("clear", "a")])).toBeNull();
  });
});

describe("What is accepted", () => {
  const request = { bookId: "6b0f8a3e-52a4-4d0b-9d0c-0d5a0b0e7a11", chapter: 0, language: "en" };
  it("needs a sentence, and has a limit", () => {
    expect(explainRequest.safeParse({ ...request, said: "Too short" }).success).toBe(false);
    expect(explainRequest.safeParse({ ...request, said: " ".repeat(40) }).success).toBe(false);
    expect(explainRequest.safeParse({ ...request, said: "x".repeat(2001) }).success).toBe(false);
    expect(explainRequest.safeParse({ ...request, said: "Nobody asked why it was so quiet." }).success).toBe(true);
  });
  it("shows a saved attempt, and ignores one it can't read", () => {
    const saved = { language: "ta", said: "x", feedback: "", ideas: [idea("clear", "a")] };
    expect(readExplained(saved)).toEqual(saved);
    expect(readExplained({ ...saved, ideas: [] })).toBeNull();
    expect(readExplained(null)).toBeNull();
  });
});
