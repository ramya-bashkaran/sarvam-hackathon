// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { chatJson, chatStream } from "@/lib/sarvam/client";
import { inEnglishLetters, translate, translateAll } from "@/lib/sarvam/translate";

const fetchMock = vi.fn();
const chat = { model: "sarvam-105b-conversations" as const, messages: [{ role: "user" as const, content: "hi" }], maxTokens: 50 };
const answer = (content: string) => Response.json({ choices: [{ message: { content } }] });
/** Splits bytes awkwardly, as a real network does, including inside Tamil letters. */
const sse = (text: string, size = 7) => {
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } }));
};
const event = (content: string, finish_reason: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;
async function collect(stream: AsyncGenerator<string, boolean>) {
  let text = "";
  for (;;) {
    const next = await stream.next();
    if (next.done) return { text, cut: next.value };
    text += next.value;
  }
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("answers that arrive in pieces", () => {
  it("joins Tamil text and ignores the final usage event", async () => {
    fetchMock.mockResolvedValue(sse(`${event("கடல் ")}${event("அமைதி", "stop")}data: {"choices":[],"usage":{}}\n\ndata: [DONE]\n\n`));
    expect(await collect(chatStream(chat))).toEqual({ text: "கடல் அமைதி", cut: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.sarvam.ai/v2/chat/completions");
    expect(init.headers["api-subscription-key"]).toBe("test-key");
    expect(JSON.parse(init.body)).toMatchObject({ stream: true, max_tokens: 50 });
  });
  it("reports an answer cut short", async () => {
    fetchMock.mockResolvedValue(sse(`${event("half", "length")}data: [DONE]\n\n`));
    expect(await collect(chatStream(chat))).toEqual({ text: "half", cut: true });
  });
});

describe("JSON answers", () => {
  const shape = z.object({ ok: z.boolean() });
  const cut = () => Response.json({ choices: [{ message: { content: '{"ok": tr' }, finish_reason: "length" }] });
  const limits = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).max_tokens);

  it("gives an answer that was cut short more room, up to Sarvam's limit", async () => {
    fetchMock.mockImplementationOnce(async () => cut()).mockImplementationOnce(async () => answer('{"ok": true}'));
    expect(await chatJson({ ...chat, maxTokens: 700 }, "x", shape)).toEqual({ ok: true });
    expect(limits()).toEqual([700, 1400]);
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => cut());
    await expect(chatJson({ ...chat, maxTokens: 4000 }, "x", shape)).rejects.toMatchObject({ code: "invalid" });
    expect(limits()).toEqual([4000, 4096]);
  });
  it("tries a third time, not calmer, when an answer got stuck on empty lines", async () => {
    const stuck = () => Response.json({ choices: [{ message: { content: `{"ok": "half a sen${"\n    ".repeat(300)}` }, finish_reason: "length" }] });
    const words = z.object({ ok: z.string() });
    fetchMock.mockResolvedValueOnce(stuck()).mockResolvedValueOnce(stuck()).mockResolvedValueOnce(answer('{"ok": "whole"}'));
    await expect(chatJson({ ...chat, maxTokens: 500 }, "check", words)).resolves.toEqual({ ok: "whole" });
    const sent = fetchMock.mock.calls.map(([, options]) => JSON.parse(String(options!.body)));
    expect(new Set(sent.map((body) => `${body.temperature} ${body.max_tokens}`)).size).toBe(1);
    fetchMock.mockReset().mockImplementation(async () => stuck());
    await expect(chatJson({ ...chat, maxTokens: 500 }, "check", words)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it("keeps the finished items of a list that ran out of room, without asking again", async () => {
    const list = z.object({ ideas: z.array(z.object({ idea: z.string(), passage: z.number() })).min(1) });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const stuck = () => Response.json({ choices: [{ message: { content: `{"ideas": [{"idea": "Share.", "passage": 8}, {"idea": "Be kind.", "passage": 14.${"0".repeat(900)}` }, finish_reason: "length" }] });
    fetchMock.mockImplementation(async () => stuck());
    expect(await chatJson({ ...chat, fewerWillDo: true }, "x", list)).toEqual({ ideas: [{ idea: "Share.", passage: 8 }, { idea: "Be kind.", passage: 14 }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.join()).not.toMatch(/Share|kind/);
    await expect(chatJson(chat, "x", list)).rejects.toMatchObject({ code: "invalid" });
  });
  it("asks for numbers as text, and reads the first one", async () => {
    fetchMock.mockImplementation(async () => answer('{"idea": "Share.", "passage": "8, 9 and 10"}'));
    expect(await chatJson(chat, "x", z.object({ idea: z.string(), passage: z.number() }))).toEqual({ idea: "Share.", passage: 8 });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).response_format.json_schema.schema.properties.passage).toEqual({ type: "string" });
  });
  it("keeps the same room when the answer was only the wrong shape", async () => {
    fetchMock.mockImplementationOnce(async () => answer("nonsense")).mockImplementationOnce(async () => answer('{"ok": true}'));
    await chatJson({ ...chat, maxTokens: 700 }, "x", shape);
    expect(limits()).toEqual([700, 700]);
  });
});

describe("problems", () => {
  it.each([[403, "setup", 1], [402, "credits", 1], [400, "failed", 1], [429, "busy", 2], [500, "failed", 2], [503, "busy", 2]])(
    "status %i becomes %s after %i tries", async (status, code, tries) => {
      fetchMock.mockImplementation(async () => new Response("secret detail", { status }));
      const failure = await collect(chatStream(chat)).catch((e) => e);
      expect(failure).toMatchObject({ code });
      expect(failure.message).not.toContain("secret");
      expect(fetchMock).toHaveBeenCalledTimes(tries);
    });
  it("recovers when the second try works", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("network")).mockResolvedValueOnce(sse(`${event("ok")}data: [DONE]\n\n`));
    expect((await collect(chatStream(chat))).text).toBe("ok");
  });
  it("explains a missing key without calling Sarvam", async () => {
    vi.stubEnv("SARVAM_API_KEY", "");
    await expect(translate("hi", "ta-IN")).rejects.toMatchObject({ code: "setup" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("translating a paragraph", () => {
  const sent = () => fetchMock.mock.calls.map(([url, init]) => [String(url).replace("https://api.sarvam.ai", ""), JSON.parse(init.body)]);
  it("splits long ones into pieces the translator takes, and joins them again", async () => {
    fetchMock.mockImplementation(async () => Response.json({ translated_text: " வணக்கம் " }));
    expect(await translateAll("Hello there. ".repeat(140).trim(), "ta-IN")).toBe("வணக்கம் வணக்கம் வணக்கம்");
    expect(sent().every(([path, body]) => path === "/translate" && body.input.length <= 1000 && body.target_language_code === "ta-IN")).toBe(true);
  });
  it("writes Tamil in English letters", async () => {
    fetchMock.mockImplementation(async () => Response.json({ transliterated_text: "mazhai" }));
    expect(await inEnglishLetters("மழை")).toBe("mazhai");
    expect(sent()).toEqual([["/transliterate", { input: "மழை", source_language_code: "ta-IN", target_language_code: "en-IN" }]]);
  });
  it("doesn't pass on an empty answer", async () => {
    fetchMock.mockImplementation(async () => Response.json({ transliterated_text: " " }));
    await expect(inEnglishLetters("மழை")).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("checked JSON", () => {
  const schema = z.object({ genre: z.enum(["fantasy", "horror"]) });
  it("asks again once when the shape is wrong", async () => {
    fetchMock.mockResolvedValueOnce(answer('{"genre":"cookery"}')).mockResolvedValueOnce(answer('{"genre":"fantasy"}'));
    expect(await chatJson({ ...chat, model: "sarvam-105b" }, "book", schema)).toEqual({ genre: "fantasy" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ reasoning_effort: "none", response_format: { type: "json_schema", json_schema: { strict: true } } });
  });
  it("uses a broken answer that still holds every field, and doesn't pay for another", async () => {
    fetchMock.mockResolvedValueOnce(answer('{"genre": "fantasy" "why": "A "giant", and winter.”}'));
    expect(await chatJson(chat, "book", schema.extend({ why: z.string() }))).toEqual({ genre: "fantasy", why: 'A "giant", and winter.' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("gives up after two bad answers", async () => {
    fetchMock.mockImplementation(async () => answer("not json"));
    await expect(chatJson(chat, "book", schema)).rejects.toMatchObject({ code: "invalid" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
