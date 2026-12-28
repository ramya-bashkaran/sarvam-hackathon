// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROFESSOR_VOICE, speakable } from "@/lib/tutor/voice";

vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ reader: { id: "reader" } as { id: string } | null, allowed: true, rpcCalls: [] as [string, unknown][] }));
vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: { rpc: async (name: string, args: unknown) => { h.rpcCalls.push([name, args]); return { data: h.allowed, error: null }; } },
  }),
}));
const { POST } = await import("@/app/api/tutor/voice/route");
const fetchMock = vi.fn<(url: string, init: { body: FormData | string }) => Promise<Response>>();

const listen = (fields: Record<string, string> = {}, type = "audio/webm;codecs=opus", size = 900) => {
  const form = new FormData();
  form.set("audio", new Blob([new Uint8Array(size)], { type }), "recording");
  for (const [name, value] of Object.entries({ language: "ta", ...fields })) form.set(name, value);
  return POST(new Request("http://local/", { method: "POST", body: form }));
};
const say = (body: unknown) => POST(new Request("http://local/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));

beforeEach(() => {
  Object.assign(h, { reader: { id: "reader" }, allowed: true, rpcCalls: [] });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("what is said aloud", () => {
  it("leaves out source numbers, links and marks", () => {
    expect(speakable("## Light\n- It **scatters** [1, 2]. See https://example.com/x now.")).toBe("Light It scatters . See now.");
  });
  it("stops long text at a sentence", () => {
    const long = "Light bends. ".repeat(300);
    const said = speakable(long);
    expect(said.length).toBeLessThanOrEqual(2500);
    expect(said.endsWith("bends.")).toBe(true);
  });
});

describe("the professor listening", () => {
  it("turns a recording into text, in the language spoken", async () => {
    fetchMock.mockImplementation(async () => Response.json({ transcript: " ஒளி எப்படி வளைகிறது? " }));
    expect(await (await listen()).json()).toEqual({ text: "ஒளி எப்படி வளைகிறது?" });
    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.sarvam.ai/speech-to-text");
    expect([form.get("model"), form.get("language_code")]).toEqual(["saaras:v4", "ta-IN"]);
    expect(h.rpcCalls).toEqual([["claim_tutor", { what: "tutor_voice" }]]);
  });
  it("explains silence, bad recordings, failures and limits, and pays only when it listens", async () => {
    expect((await listen({}, "text/plain")).status).toBe(400);
    expect((await listen({ language: "fr" })).status).toBe(400);
    expect((await listen({}, "audio/webm", 100)).status).toBe(400);
    expect((await listen({}, "audio/webm", 1_600_000)).status).toBe(413);
    expect(h.rpcCalls).toHaveLength(0);
    fetchMock.mockImplementation(async () => Response.json({ transcript: "" }));
    expect((await listen()).status).toBe(422);
    fetchMock.mockImplementation(async () => new Response("{}", { status: 400 }));
    expect((await listen()).status).toBe(503);
    h.allowed = false;
    expect((await listen()).status).toBe(429);
    h.reader = null;
    expect((await listen()).status).toBe(401);
  });
});

describe("the professor speaking", () => {
  it("answers with an MP3 in the professor's voice", async () => {
    fetchMock.mockImplementation(async () => Response.json({ audios: [Buffer.from("mp3").toString("base64")] }));
    const response = await say({ text: "Light **bends** [1].", language: "en" });
    expect(response.headers.get("content-type")).toBe("audio/mpeg");
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe("mp3");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({
      text: "Light bends .", language_code: "en-IN", model: "bulbul:v4-flash", speaker: PROFESSOR_VOICE.en, pace: 0.97,
    });
    expect(h.rpcCalls).toEqual([["claim_tutor", { what: "tutor_voice" }]]);
  });
  it("speaks Tamil in the Tamil voice", async () => {
    fetchMock.mockImplementation(async () => Response.json({ audios: [Buffer.from("mp3").toString("base64")] }));
    await say({ text: "வணக்கம்", language: "ta" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({ language_code: "ta-IN", speaker: PROFESSOR_VOICE.ta });
  });
  it("refuses nonsense, a missing sign-in and a used-up limit before Sarvam is asked", async () => {
    expect((await say({ text: "", language: "en" })).status).toBe(400);
    expect((await say({ text: "[1]", language: "en" })).status).toBe(400);
    expect((await say({ text: "Hi", language: "fr" })).status).toBe(400);
    h.allowed = false;
    expect((await say({ text: "Hi", language: "en" })).status).toBe(429);
    h.reader = null;
    expect((await say({ text: "Hi", language: "en" })).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
