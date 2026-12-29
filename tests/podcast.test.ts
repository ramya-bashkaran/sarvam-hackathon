// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copied, splitOpening, tidyScript, writeScript } from "@/lib/podcast/script";
import type { PodcastLine } from "@/lib/podcast/types";

vi.mock("server-only", () => ({}));

const sentence = "The station turns slowly, and nobody on board can remember why the bell rings at noon.";
const turns = (count: number, text = sentence) => Array.from({ length: count }, (_, i): PodcastLine => ({ host: i % 2 ? "friend" : "bee", text }));
const length = (lines: PodcastLine[]) => lines.reduce((sum, l) => sum + l.text.length, 0);

describe("podcast scripts", () => {
  it("always ends with BookieBee asking the chapter's question", () => {
    expect(tidyScript(turns(12), "Why does the bell ring?", "en")?.at(-1)).toEqual({ host: "bee", text: "As you read, carry this question with you. Why does the bell ring?", tone: "warm" });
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
  it("keeps the tone of each line, and takes out dots that make a voice choppy", () => {
    const script = tidyScript([{ host: "bee", text: "Wait... a door that never opens…", tone: "hushed" }, ...turns(11).map((l, i): PodcastLine => ({ ...l, host: i % 2 ? "bee" : "friend" }))], "Why?", "en");
    expect(script?.[0]).toEqual({ host: "bee", text: "Wait, a door that never opens.", tone: "hushed" });
  });
  it("keeps quick reactions as turns of their own", () => {
    const quick = turns(24).map((l, i) => (i % 3 === 1 ? { ...l, text: "Really?" } : l));
    expect(tidyScript(quick, "Why?", "en")!.filter((l) => l.text === "Really?")).toHaveLength(8);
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

describe("keeping a story's ending", () => {
  const paragraphs = ["The giant built a wall. ".repeat(20), "It was always winter. ".repeat(20), "Then a boy cried. ".repeat(30), "ENDING. ".repeat(100)];
  const fetchMock = vi.fn();
  const supabase = { rpc: async () => ({ data: true, error: null }) } as unknown as SupabaseClient;
  const script = () => Response.json({ choices: [{ message: { content: JSON.stringify({ lines: turns(14).map((l) => ({ ...l, tone: "warm" })) }) } }] });
  const prism = (yes: number) => Response.json({ answers: { gives_away: { type: "noul", noul: yes } } });
  const sent = (n: number) => JSON.parse(fetchMock.mock.calls[n][1].body);
  const episode = (genre: string) => ({ book: { title: "Tales", author: null, genre } as never, chapterTitle: "One", paragraphs, language: "en" as const, level: "beginner" as const, guide: { question: "Why a wall?", notes: "The giant dies.", ideas: [] } });
  beforeEach(() => { vi.stubGlobal("fetch", fetchMock); vi.stubEnv("SARVAM_API_KEY", "k"); });
  afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("splits a chapter after about a quarter, in whole paragraphs", () => {
    const { opening, rest } = splitOpening(paragraphs);
    expect(opening).toEqual(paragraphs.slice(0, 2));
    expect(rest).toEqual(paragraphs.slice(2));
    expect(splitOpening(["Short."])).toEqual({ opening: ["Short."], rest: [] });
  });
  it("shows the writer only how the story begins", async () => {
    fetchMock.mockResolvedValueOnce(script()).mockResolvedValueOnce(prism(0.1));
    await writeScript(supabase, episode("fantasy"));
    const words = JSON.stringify(sent(0).messages);
    expect(words).toContain("The giant built a wall.");
    expect(words).not.toMatch(/ENDING|The giant dies/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("writes the episode again, once, if it still gives the story away", async () => {
    fetchMock.mockResolvedValueOnce(script()).mockResolvedValueOnce(prism(0.95)).mockResolvedValueOnce(script());
    expect(await writeScript(supabase, episode("fantasy"))).not.toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sent(2).messages[0].content).toContain("gave the story away");
  });
  it("writes the episode again when a line gets the story wrong, and drops one that is still wrong", async () => {
    const checked = (id: string) => Response.json({ answers: { [id]: { type: "noul", noul: 0.9 }, gives_away: { type: "noul", noul: 0.1 } } });
    const numbered = Response.json({ choices: [{ message: { content: JSON.stringify({ lines: turns(14).map((l, i) => ({ ...l, text: `${l.text} Turn ${i}.`, tone: "warm" })) }) } }] });
    fetchMock.mockResolvedValueOnce(script()).mockResolvedValueOnce(checked("line_2")).mockResolvedValueOnce(numbered).mockResolvedValueOnce(checked("line_3"));
    const lines = await writeScript(supabase, episode("fantasy"));
    expect(sent(1).state.opening).toContain("The giant built a wall.");
    expect(sent(2).messages[0].content).toContain(`got the story wrong in these lines: "${sentence}"`);
    expect(lines.map((l) => l.text).join(" ")).toContain("Turn 3.");
    expect(lines.map((l) => l.text).join(" ")).not.toContain("Turn 2.");
    expect(lines.at(-1)?.text).toContain("Why a wall?");
  });
  it("notices when the hosts only read the book out", async () => {
    const line = (text: string): PodcastLine => ({ host: "bee", text });
    expect(copied([line("The giant built a wall. The giant built a wall.")], paragraphs)).toBe(1);
    expect(copied([line("Why would anyone shut children out of a garden they never use?")], paragraphs)).toBe(0);
    fetchMock.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({ lines: turns(14, "The giant built a wall. The giant built a wall. The giant built a wall. It was always winter.").map((l) => ({ ...l, tone: "warm" })) }) } }] }))
      .mockResolvedValueOnce(prism(0.1)).mockResolvedValueOnce(script());
    await writeScript(supabase, episode("fantasy"));
    expect(sent(2).messages[0].content).toContain("read the book out");
    expect(sent(2).messages[0].content).not.toContain("gave the story away");
  });
  it("keeps the script when Prism can't answer", async () => {
    fetchMock.mockResolvedValueOnce(script()).mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await writeScript(supabase, episode("fantasy"))).not.toHaveLength(0);
  });
  it("still explains the ideas of a book that isn't a story", async () => {
    fetchMock.mockResolvedValueOnce(script());
    await writeScript(supabase, episode("general"));
    expect(JSON.stringify(sent(0).messages)).toContain("The giant dies.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
