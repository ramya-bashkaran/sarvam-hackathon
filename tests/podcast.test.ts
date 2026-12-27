// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { tidyScript } from "@/lib/podcast/script";
import type { PodcastLine } from "@/lib/podcast/types";

vi.mock("server-only", () => ({}));

const sentence = "The station turns slowly, and nobody on board can remember why the bell rings at noon.";
const turns = (count: number, text = sentence) => Array.from({ length: count }, (_, i): PodcastLine => ({ host: i % 2 ? "friend" : "bee", text }));
const length = (lines: PodcastLine[]) => lines.reduce((sum, l) => sum + l.text.length, 0);

describe("podcast scripts", () => {
  it("always ends with BookieBee asking the chapter's question", () => {
    expect(tidyScript(turns(12), "Why does the bell ring?", "en")?.at(-1)).toEqual({ host: "bee", text: "As you read, carry this question with you. Why does the bell ring?" });
  });
  it("leaves only words that should be spoken", () => {
    const script = tidyScript([{ host: "bee", text: "BookieBee: **Imagine** a door [2] (laughs softly) that never opens." }, ...turns(11).map((l, i): PodcastLine => ({ ...l, host: i % 2 ? "bee" : "friend" }))], "Why?", "en");
    expect(script?.[0].text).toBe("Imagine a door that never opens.");
  });
  it("keeps a long script within the budget, and long turns at a sentence end", () => {
    const script = tidyScript(turns(30, `${sentence} ${sentence} ${sentence} ${sentence} ${sentence} ${sentence}`), "Why?", "en")!;
    expect(length(script)).toBeLessThanOrEqual(3400);
    expect(script.slice(0, -1).every((l) => l.text.length <= 450 && l.text.endsWith("."))).toBe(true);
  });
  it("joins turns from the same host", () => {
    const script = tidyScript([{ host: "bee", text: "One." }, { host: "bee", text: "Two." }, ...turns(11).map((l, i): PodcastLine => ({ ...l, host: i % 2 ? "bee" : "friend" }))], "Why?", "en");
    expect(script?.[0]).toEqual({ host: "bee", text: "One. Two." });
  });
  it("turns down scripts that are short, one-sided or in the wrong language", () => {
    expect(tidyScript(turns(4), "Why?", "en")).toBeNull();
    expect(tidyScript(turns(14).map((l) => ({ ...l, host: "bee" as const })), "Why?", "en")).toBeNull();
    expect(tidyScript(turns(14), "ஏன்?", "ta")).toBeNull();
    const tamil = turns(14, "அந்த நிலையம் மெதுவாகச் சுழல்கிறது. மணி ஏன் ஒலிக்கிறது என்று யாருக்கும் நினைவில்லை.");
    expect(tidyScript(tamil, "Why?", "en")).toBeNull();
    expect(tidyScript(tamil, "ஏன்?", "ta")?.at(-1)?.text).toMatch(/ஏன்\?$/);
  });
});
