// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerWithLooks, MOST_LOOKS } from "@/lib/bee/look";
import type { Prepared } from "@/lib/bee/prepare";
import { MAY_LOOK } from "@/lib/bee/prompts";

const fetchMock = vi.fn();
const sse = (...events: object[]) => new Response([...events.map((e) => `data: ${JSON.stringify({ choices: [e] })}`), "data: [DONE]", ""].join("\n\n"));
const says = (content: string) => sse({ delta: { content }, finish_reason: "stop" });
/** A call arrives in pieces, as it does from Sarvam. */
const looks = (args: string, name = "look_in_book") => sse(
  { delta: { tool_calls: [{ index: 0, id: "c1", function: { name, arguments: "" } }] } },
  { delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(0, 6) } }] } },
  { delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(6) } }] }, finish_reason: "tool_calls" },
);
const looked: string[] = [];
const prepared = (changes: Partial<Prepared> = {}): Prepared => ({
  chat: { model: "sarvam-105b-conversations", maxTokens: 100, messages: [{ role: "system", content: `Be kind.\n${MAY_LOOK}\nEnd.` }] },
  sources: [{ label: 1, chapter: 0, paragraph: 0 }], partial: false, read: [], canLook: true,
  look: async (words) => {
    looked.push(words);
    return { sources: [{ label: looked.length + 1, chapter: 0, paragraph: looked.length }], text: `[${looked.length + 1}] More.` };
  },
  ...changes,
});
const heard: string[] = [];
const run = (p = prepared(), may = async () => true) => answerWithLooks(p, new AbortController().signal, may, {
  onText: (t) => heard.push(t), onLook: () => heard.push("LOOK"), onSources: (s) => heard.push(`sources ${s.length}`),
});
const sent = (n: number) => JSON.parse(fetchMock.mock.calls[n][1].body);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SARVAM_API_KEY", "k");
  vi.spyOn(console, "error").mockImplementation(() => {});
  looked.length = heard.length = 0;
});
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("looking in the book again", () => {
  it("costs nothing when the first passages have the answer", async () => {
    fetchMock.mockResolvedValueOnce(says("He built a wall [1]."));
    expect(await run()).toMatchObject({ answer: "He built a wall [1].", cut: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(heard).toEqual(["He built a wall [1]."]);
  });
  it("searches with the model's own words, then answers from what it found", async () => {
    fetchMock.mockResolvedValueOnce(looks('{"words":"giant wall"}')).mockResolvedValueOnce(says("Here [2]."));
    const { answer, sources } = await run();
    expect([answer, looked, sources.length]).toEqual(["Here [2].", ["giant wall"], 2]);
    expect(heard).toEqual(["LOOK", "sources 2", "Here [2]."]);
    expect(sent(1).messages.slice(1)).toEqual([
      { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "look_in_book", arguments: '{"words":"giant wall"}' } }] },
      { role: "tool", tool_call_id: "c1", content: "<passages>\n[2] More.\n</passages>" },
    ]);
  });
  it("must answer after two searches", async () => {
    fetchMock.mockImplementation(async (_, { body }) => (JSON.parse(body).tool_choice === "none" ? says("The book doesn't say so far.") : looks('{"words":"giant"}')));
    expect((await run()).answer).toBe("The book doesn't say so far.");
    expect(looked).toHaveLength(MOST_LOOKS);
    expect(fetchMock).toHaveBeenCalledTimes(MOST_LOOKS + 1);
  });
  it.each([["nonsense", "{words", undefined], ["an empty search", '{"words":""}', undefined], ["another tool", '{"words":"giant"}', "delete_book"]])("ignores %s and still answers", async (_, args, name) => {
    fetchMock.mockResolvedValueOnce(looks(args, name)).mockResolvedValueOnce(says("Fine."));
    expect((await run()).answer).toBe("Fine.");
    expect(looked).toHaveLength(0);
    expect(sent(1).tool_choice).toBe("none");
  });
  it("stops searching when today's limit is used up", async () => {
    fetchMock.mockResolvedValueOnce(looks('{"words":"giant"}')).mockResolvedValueOnce(says("Fine."));
    expect((await run(prepared(), async () => false)).answer).toBe("Fine.");
    expect(looked).toHaveLength(0);
  });
  it("answers without the search when Sarvam refuses it", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 400 })).mockResolvedValueOnce(says("Fine."));
    expect((await run()).answer).toBe("Fine.");
    expect(sent(1).tools).toBeUndefined();
    expect(sent(1).messages[0].content).toBe("Be kind.\nEnd.");
  });
  it("is never offered for a summary or a simpler version", async () => {
    fetchMock.mockResolvedValueOnce(says("Simple."));
    await run(prepared({ canLook: false }));
    expect(sent(0).tools).toBeUndefined();
  });
});

describe("thinking it through", () => {
  const thinking = () => prepared({ canLook: false, chat: { model: "sarvam-105b", think: true, maxTokens: 4096, messages: [{ role: "user", content: "Why?" }] } });
  it("asks Sarvam to think", async () => {
    fetchMock.mockResolvedValueOnce(says("Because."));
    await run(thinking());
    expect(sent(0)).toMatchObject({ reasoning_effort: "medium", max_tokens: 4096 });
  });
  it("answers plainly when all the room went on thinking", async () => {
    fetchMock.mockResolvedValueOnce(sse({ delta: { reasoning_content: "Hmm" }, finish_reason: "length" })).mockResolvedValueOnce(says("Because."));
    expect(await run(thinking())).toMatchObject({ answer: "Because.", cut: false });
    expect(sent(1).reasoning_effort).toBe("none");
  });
});
