// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SarvamError, type ChatRequest, type ToolCall } from "@/lib/sarvam/client";
import { MOST_CALLS, runTutor } from "@/lib/tutor/agent";
import { checkAnswer, readCall } from "@/lib/tutor/tools";

vi.mock("server-only", () => ({}));

// Each item is one round: what the model writes, then the call it asks for.
type Round = { text?: string; call?: Omit<ToolCall, "id">; fail?: boolean };
let rounds: Round[] = [];
const seen: { tools: string[]; turns: ChatRequest["turns"]; mayCall: boolean | undefined }[] = [];

vi.mock("@/lib/sarvam/client", async (original) => ({
  ...(await original<typeof import("@/lib/sarvam/client")>()),
  async *chatStream(request: ChatRequest) {
    seen.push({ tools: (request.tools ?? []).map((t) => t.name), turns: [...(request.turns ?? [])], mayCall: request.mayCall });
    const round = rounds.shift() ?? {};
    if (round.fail) throw new (await import("@/lib/sarvam/client")).SarvamError("failed");
    if (round.text) yield round.text;
    if (round.call) request.onCall?.({ id: "call-1", ...round.call });
    return false;
  },
}));

const chat = { model: "sarvam-105b" as const, messages: [{ role: "user" as const, content: "Why is the sky blue?" }], maxTokens: 500 };
const search = (query: string): Round => ({ call: { name: "search_web", arguments: JSON.stringify({ query }) } });
const result = { title: "Sky", url: "https://example.com/sky", snippet: "Rayleigh scattering." };

beforeEach(() => {
  rounds = [];
  seen.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("tutor tool calls", () => {
  it("accepts only known tools with arguments that fit", () => {
    expect(readCall({ id: "1", name: "search_web", arguments: '{"query":"bees"}' })).toEqual({ name: "search_web", args: { query: "bees" } });
    expect(readCall({ id: "1", name: "search_web", arguments: '{"query":""}' })).toBeNull();
    expect(readCall({ id: "1", name: "search_web", arguments: "not json" })).toBeNull();
    expect(readCall({ id: "1", name: "toString", arguments: "{}" })).toBeNull();
    expect(readCall({ id: "1", name: "evaluate_answer", arguments: '{"answer":"x","key_points":[]}' })).toBeNull();
  });
  it("finds which key points an answer covers", () => {
    expect(checkAnswer("Light is scattered by AIR", ["scattered", "air", "ocean"])).toEqual({ covered: ["scattered", "air"], missing: ["ocean"] });
  });
});

describe("runTutor", () => {
  it("answers straight away when no tool is needed", async () => {
    rounds = [{ text: "Because of scattering." }];
    const text: string[] = [];
    const out = await runTutor(chat, new AbortController().signal, {}, { onText: (t) => text.push(t) });
    expect(out).toEqual({ answer: "Because of scattering.", cut: false, sources: [] });
    expect(text).toEqual(["Because of scattering."]);
    expect(seen[0].tools).toEqual(["search_web", "evaluate_answer"]);
  });
  it("searches the web, passes results back and collects sources", async () => {
    rounds = [search("why is the sky blue"), { text: "Light scatters [1]." }];
    const searched = vi.fn().mockResolvedValue([result]);
    const tools: string[] = [];
    const sources: unknown[] = [];
    const out = await runTutor(chat, new AbortController().signal, { searchWeb: searched }, { onTool: (n) => tools.push(n), onSources: (s) => sources.push(s) });
    expect(searched).toHaveBeenCalledWith("why is the sky blue", expect.any(AbortSignal));
    expect(tools).toEqual(["search_web"]);
    expect(out.answer).toBe("Light scatters [1].");
    expect(out.sources).toEqual([{ title: "Sky", url: result.url }]);
    expect(sources).toEqual([[{ title: "Sky", url: result.url }]]);
    const turn = seen[1].turns?.[0];
    expect(turn?.call.name).toBe("search_web");
    expect(turn?.answer).toContain("<web_results>");
    expect(turn?.answer).toContain("[1] Sky\nhttps://example.com/sky");
  });
  it("looks in the book only when a book is given", async () => {
    rounds = [{ call: { name: "get_book_passage", arguments: '{"query":"bell"}' } }, { text: "The bell rings at noon." }];
    const bookPassages = vi.fn().mockResolvedValue("The bell rang.");
    await runTutor(chat, new AbortController().signal, { bookPassages });
    expect(seen[0].tools).toContain("get_book_passage");
    expect(bookPassages).toHaveBeenCalledWith("bell");
    expect(seen[1].turns?.[0].answer).toBe("<passages>\nThe bell rang.\n</passages>");
  });
  it("checks the reader's answer", async () => {
    rounds = [{ call: { name: "evaluate_answer", arguments: JSON.stringify({ answer: "Light scatters", key_points: ["scatter", "air"] }) } }, { text: "Nearly!" }];
    await runTutor(chat, new AbortController().signal);
    expect(seen[1].turns?.[0].answer).toContain("Covered: scatter\nMissing: air");
  });
  it("tells the model when a call can't be used, and carries on", async () => {
    rounds = [{ call: { name: "delete_everything", arguments: "{}" } }, { text: "Fine." }];
    const out = await runTutor(chat, new AbortController().signal);
    expect(out.answer).toBe("Fine.");
    expect(seen[1].turns?.[0].answer).toContain("couldn't be used");
  });
  it("tells the model when a tool fails", async () => {
    rounds = [search("sky"), { text: "From memory." }];
    const out = await runTutor(chat, new AbortController().signal, { searchWeb: vi.fn().mockRejectedValue(new Error("boom")) });
    expect(out.answer).toBe("From memory.");
    expect(seen[1].turns?.[0].answer).toContain("couldn't be used");
  });
  it("stops asking for tools after the limit", async () => {
    rounds = Array.from({ length: MOST_CALLS + 1 }, (_, i) => search(`q${i}`));
    rounds[MOST_CALLS] = { text: "Enough." };
    const searched = vi.fn().mockResolvedValue([]);
    const out = await runTutor(chat, new AbortController().signal, { searchWeb: searched });
    expect(searched).toHaveBeenCalledTimes(MOST_CALLS);
    expect(seen.at(-1)?.mayCall).toBe(false);
    expect(out.answer).toBe("Enough.");
  });
  it("answers without tools when they are what failed", async () => {
    rounds = [{ fail: true }, { text: "Plain answer." }];
    const out = await runTutor(chat, new AbortController().signal);
    expect(out.answer).toBe("Plain answer.");
    expect(seen[1].tools).toEqual([]);
  });
  it("passes on other Sarvam errors", async () => {
    rounds = [{ fail: true }, { fail: true }];
    await expect(runTutor(chat, new AbortController().signal)).rejects.toBeInstanceOf(SarvamError);
  });
});
