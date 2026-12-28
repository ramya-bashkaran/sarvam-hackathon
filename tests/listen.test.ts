// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { namesIn } from "@/lib/names";

vi.mock("server-only", () => ({}));
const BOOK = "3f0c8a52-7c1e-4a57-9f0e-1f2d3c4b5a69";
const h = vi.hoisted(() => ({ reader: { id: "reader" } as { id: string } | null, allowed: true, entry: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: {
      rpc: async () => ({ data: h.allowed, error: null }),
      from: (table: string) => {
        const query: Record<string, unknown> = {};
        for (const step of ["select", "eq", "match"]) query[step] = () => query;
        query.maybeSingle = async () => ({ error: null, data: table === "chapters" ? { title: "The Garden", paragraphs: ["Then Meenakshi spoke. We saw Meenakshi."] } : h.entry });
        return query;
      },
    },
  }),
}));
const { POST } = await import("@/app/api/listen/route");
const fetchMock = vi.fn<(url: string, init: { body: FormData }) => Promise<Response>>();

const speak = (fields: Record<string, string> = {}) => {
  const form = new FormData();
  form.set("audio", new Blob([new Uint8Array(900)], { type: "audio/webm;codecs=opus" }), "recording");
  for (const [name, value] of Object.entries({ language: "en", ...fields })) form.set(name, value);
  return POST(new Request("http://local/", { method: "POST", body: form }));
};
const about = { bookId: BOOK, chapter: "1" };
const sent = (n = 0) => fetchMock.mock.calls[n][1].body;

beforeEach(() => {
  Object.assign(h, { reader: { id: "reader" }, allowed: true, entry: { furthest_chapter: 1, books: { title: "Fables", author: "Aesop", genre: "children", chapter_count: 3 } } });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("names to listen for", () => {
  it("finds people and places that come up more than once, most often first", () => {
    const text = ["The road was long. Then Rama met Sita Devi, and Rama smiled.", "Later Rama saw Sita Devi near Ayodhya."];
    expect(namesIn(["The Forest", "Chapter 4: The Bridge", "Chapter IV"], text)).toEqual(["The Forest", "The Bridge", "Rama", "Sita Devi"]);
  });
  it("leaves out words that only open a sentence", () => {
    expect(namesIn([], ["Then he left. Then she left. Then they left."])).toEqual([]);
  });
  it("stays inside Sarvam's limits", () => {
    const many = Array.from({ length: 90 }, (_, i) => `Name${"abcdefghij"[i % 10]}${"klmnopqrst"[Math.floor(i / 10)]}`);
    const names = namesIn(["x".repeat(200), " ", "Book"], [many.map((n) => `saw ${n}, saw ${n}`).join(" ")]);
    expect(names).toHaveLength(50);
    expect(names[0]).toBe("Book");
  });
});

describe("turning a recording into text", () => {
  it("tells Sarvam the names in the chapter", async () => {
    fetchMock.mockImplementation(async () => Response.json({ transcript: " Meenakshi was right. " }));
    expect(await (await speak(about)).json()).toEqual({ text: "Meenakshi was right.", tidied: false });
    expect(JSON.parse(sent().get("keyterms") as string)).toEqual(["Fables", "Aesop", "The Garden", "Meenakshi"]);
  });
  it("sends no names from a chapter the reader hasn't reached, and still listens", async () => {
    fetchMock.mockImplementation(async () => Response.json({ transcript: "Hello" }));
    expect((await speak({ ...about, chapter: "2" })).status).toBe(200);
    expect((await speak()).status).toBe(200);
    expect([sent(0).get("keyterms"), sent(1).get("keyterms")]).toEqual([null, null]);
  });
  it("tidies a note, in the reader's own words", async () => {
    fetchMock.mockImplementation(async () => Response.json({ text: "Meenakshi knew.", transcript: "um Meenakshi knew", degraded: null }));
    expect(await (await speak({ ...about, note: "1" })).json()).toEqual({ text: "Meenakshi knew.", tidied: true });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.sarvam.ai/v2/dictate");
    expect(JSON.parse(sent().get("vocabulary") as string)).toContainEqual({ word: "Meenakshi" });
    expect(JSON.parse(sent().get("style") as string)).toMatchObject({ preset: "clean", rules: expect.stringContaining("own words") });
  });
  it("gives the plain words when tidying fails", async () => {
    fetchMock.mockImplementation(async () => Response.json({ text: "um she knew", transcript: "um she knew", degraded: "llm_timeout" }));
    expect(await (await speak({ note: "1" })).json()).toEqual({ text: "um she knew", tidied: false });
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url) => (url.endsWith("/v2/dictate") ? new Response("{}", { status: 400 }) : Response.json({ transcript: "um she knew" })));
    expect(await (await speak({ note: "1" })).json()).toEqual({ text: "um she knew", tidied: false });
  });
  it("doesn't pay twice when credits are gone, and explains silence and limits", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 402 }));
    expect((await speak({ note: "1" })).status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockImplementation(async () => Response.json({ text: "", transcript: "", degraded: null }));
    expect((await speak({ note: "1" })).status).toBe(422);
    h.allowed = false;
    expect((await speak()).status).toBe(429);
    h.reader = null;
    expect((await speak()).status).toBe(401);
  });
});
