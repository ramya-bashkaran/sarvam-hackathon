// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heardConsent, passage, pickWords } from "@/lib/loved/consent";
import { toWav } from "@/lib/wav";

vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({
  reader: { id: "u1", isGuest: false } as { id: string; isGuest: boolean } | null,
  claim: "ok", words: ["mango", "river", "lamp", "window"] as string[] | null, chosen: [] as unknown[], saved: [] as unknown[], saveFails: false,
}));
vi.mock("@/lib/supabase/server", () => ({ getReader: async () => ({ reader: h.reader, supabase: { rpc: async () => ({ data: h.claim, error: null }) } }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: { chosen?: unknown }) => {
      if (name === "set_voice_words") h.chosen.push(args);
      return { data: name === "take_voice_words" ? h.words : null, error: null };
    },
    from: () => ({
      insert: (row: { name: string }) => ({ select: () => ({ single: async () => {
        h.saved.push(row);
        return h.saveFails ? { data: null, error: { message: "duplicate" } } : { data: { id: "v1", name: row.name }, error: null };
      } }) }),
    }),
  }),
}));
const { POST } = await import("@/app/api/voices/route");
const words = await import("@/app/api/voices/words/route");
const { removeLovedVoice } = await import("@/lib/loved/remove");
const { speakAs } = await import("@/lib/sarvam/voices");

const fetchMock = vi.fn<(url: string, init: { method: string; body: FormData }) => Promise<Response>>();
const EN = ["mango", "river", "lamp", "window"];
let said = passage("en", EN);
let create = () => Response.json({ status: "success", data: { voice_id: "svc-1", status: "saved" } }, { status: 201 });
const paths = () => fetchMock.mock.calls.map(([url, init]) => `${init.method} ${new URL(url).pathname}`);
const record = (fields: Record<string, string> = {}) => {
  const form = new FormData();
  form.set("audio", toWav(new Float32Array(24_000)), "voice.wav");
  for (const [name, value] of Object.entries({ language: "en", name: " Amma ", ...fields })) form.set(name, value);
  return POST(new Request("http://local/", { method: "POST", body: form }));
};

beforeEach(() => {
  Object.assign(h, { reader: { id: "u1", isGuest: false }, claim: "ok", words: EN, chosen: [], saved: [], saveFails: false });
  said = passage("en", EN);
  create = () => Response.json({ status: "success", data: { voice_id: "svc-1", status: "saved" } }, { status: 201 });
  fetchMock.mockImplementation(async (url) => (url.endsWith("/speech-to-text") ? Response.json({ transcript: said }) : url.endsWith("/voices/create") ? create() : new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the consent an adult reads aloud", () => {
  it.each(["en", "ta"] as const)("is accepted in %s when the whole passage is read", (language) => {
    for (let i = 0; i < 50; i++) {
      const chosen = pickWords(language);
      expect(new Set(chosen).size).toBe(4);
      expect(heardConsent(passage(language, chosen), language, chosen)).toBe("yes");
    }
  });
  it("forgives capitals, punctuation and one misheard word", () => {
    expect(heardConsent("I'm an ADULT and this is my own voice, I agree that Read Aura may copy it. My words are Mangoe, river, clamp and door", "en", EN)).toBe("yes");
  });
  it.each([
    ["I am an adult, this is my voice, and I do not agree. Mango river lamp window", "no_consent"],
    ["Mango river lamp window", "no_consent"],
    ["I agree that Readora may copy my voice. Mango river lamp window", "no_consent"],
    ["I am an adult, this is my voice, I agree. Garden pepper tiger market", "wrong_words"],
    ["I am an adult, this is my voice, I agree. Window lamp river mango", "wrong_words"],
    ["", "no_consent"],
  ])("refuses: %s", (transcript, answer) => expect(heardConsent(transcript, "en", EN)).toBe(answer));
  it("refuses a Tamil no", () => {
    const chosen = pickWords("ta");
    expect(heardConsent(passage("ta", chosen).replace("சம்மதிக்கிறேன்", "சம்மதிக்கவில்லை"), "ta", chosen)).toBe("no_consent");
  });
});

describe("copying a voice", () => {
  it("gives four words, but not to guests or visitors", async () => {
    const ask = () => words.POST(new Request("http://local/", { method: "POST", body: JSON.stringify({ language: "ta" }) }));
    expect((await (await ask()).json()).words).toHaveLength(4);
    expect(h.chosen).toHaveLength(1);
    h.reader = { id: "u1", isGuest: true };
    expect((await ask()).status).toBe(403);
    expect((await record()).status).toBe(403);
    h.reader = null;
    expect((await ask()).status).toBe(401);
    expect((await record()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("copies it once the consent is heard, without telling Sarvam whose it is", async () => {
    expect(await (await record()).json()).toEqual({ voice: { id: "v1", name: "Amma" } });
    expect(paths()).toEqual(["POST /speech-to-text", "POST /voices/create"]);
    const sent = fetchMock.mock.calls[1][1].body;
    expect(sent.get("name")).toMatch(/^readora-[0-9a-f]{8}$/);
    expect(sent.get("language")).toBe("en-IN");
    expect((sent.get("file") as File).type).toBe("audio/wav");
    expect(h.saved).toEqual([{ user_id: "u1", name: "Amma", sarvam_id: "svc-1" }]);
  });
  it.each([["the words are missing", "I am an adult, this is my voice and I agree."], ["there is no consent", "mango river lamp window"]])("copies nothing when %s", async (_, transcript) => {
    said = transcript;
    expect((await record()).status).toBe(422);
    expect(paths()).toEqual(["POST /speech-to-text"]);
  });
  it.each([["have", 409], ["limit", 429], ["full", 503]])("spends nothing when the answer is '%s'", async (claim, status) => {
    h.claim = claim;
    expect((await record()).status).toBe(status);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("needs fresh words, a name and a recording", async () => {
    h.words = null;
    expect((await record()).status).toBe(410);
    expect((await record({ name: "  " })).status).toBe(400);
    expect((await record({ language: "hi" })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("says what is wrong with a poor recording, and tries only once", async () => {
    create = () => Response.json({ error: { code: "VALIDATION_FAILED", message: "x", failed_checks: ["snr"], failure_reasons: ["x"] } }, { status: 422 });
    const poor = await record();
    expect([poor.status, (await poor.json()).message]).toEqual([422, "There was too much noise around you. Try a quieter room."]);
    create = () => Response.json({ error: { code: "TIER_LIMIT_REACHED" } }, { status: 403 });
    expect((await (await record()).json()).message).toContain("no room");
    fetchMock.mockClear();
    create = () => new Response("{}", { status: 502 });
    expect((await record()).status).toBe(503);
    expect(paths()).toEqual(["POST /speech-to-text", "POST /voices/create"]);
  });
  it("deletes the copy at Sarvam when we can't save it", async () => {
    h.saveFails = true;
    expect((await record()).status).toBe(500);
    expect(paths().at(-1)).toBe("DELETE /voices/delete/svc-1");
  });
});

describe("using and deleting a voice", () => {
  it("reads in the copied voice", async () => {
    fetchMock.mockImplementation(async () => Response.json({ audio_b64: Buffer.from("sound").toString("base64"), request_id: "r" }));
    expect(Buffer.from(await speakAs("svc-1", "வணக்கம்", "ta", 0.92)).toString()).toBe("sound");
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({ voice_id: "svc-1", text: "வணக்கம்", language_code: "ta-IN", pace: "0.92", output_audio_codec: "mp3" });
  });

  const steps: string[] = [];
  const admin = (row: object | null) => ({
    from: (table: string) => ({
      select: () => ({ eq: () => {
        if (table === "narrations") return Promise.resolve({ data: [{ id: "n1" }], error: null });
        const rows = Promise.resolve({ data: row ? [row] : [], error: null });
        return Object.assign(rows, { eq: () => rows });
      } }),
      delete: () => ({ eq: async (_: string, id: string) => (steps.push(`row ${id}`), { data: null, error: null }) }),
    }),
    storage: { from: () => ({ list: async (path: string) => ({ data: path === "u1/n1" ? [{ name: "0.mp3" }] : [], error: null }), remove: async (files: string[]) => (steps.push(...files), { data: [], error: null }) }) },
  }) as unknown as SupabaseClient;
  beforeEach(() => void steps.splice(0));

  it("goes at Sarvam, then its recordings, then our row", async () => {
    expect(await removeLovedVoice(admin({ id: "v1", sarvam_id: "svc-1" }), "u1")).toBe(true);
    expect(paths()).toEqual(["DELETE /voices/delete/svc-1"]);
    expect(steps).toEqual(["u1/n1/0.mp3", "row v1"]);
  });
  it("counts a voice Sarvam no longer has as deleted", async () => {
    fetchMock.mockImplementation(async () => Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 }));
    expect(await removeLovedVoice(admin({ id: "v1", sarvam_id: "svc-1" }), "u1")).toBe(true);
    expect(steps).toHaveLength(2);
  });
  it("keeps everything when Sarvam can't be reached, so it can be tried again", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 500 }));
    await expect(removeLovedVoice(admin({ id: "v1", sarvam_id: "svc-1" }), "u1")).rejects.toThrow();
    expect(steps).toEqual([]);
  });
  it("can delete just one of the voices", async () => {
    expect(await removeLovedVoice(admin({ id: "v1", sarvam_id: "svc-1" }), "u1", "v1")).toBe(true);
    expect(steps).toEqual(["u1/n1/0.mp3", "row v1"]);
  });
  it("does nothing for a reader without one", async () => {
    expect(await removeLovedVoice(admin(null), "u1")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the recording we send", () => {
  it("is a WAV file Sarvam can read, and loud sounds don't wrap around", async () => {
    const view = new DataView(await toWav(new Float32Array([0, 1, -1, 3]), 24_000).arrayBuffer());
    const text = (at: number) => String.fromCharCode(...new Uint8Array(view.buffer, at, 4));
    expect([text(0), text(8), text(36)]).toEqual(["RIFF", "WAVE", "data"]);
    expect([view.getUint16(22, true), view.getUint32(24, true), view.getUint16(34, true), view.getUint32(40, true)]).toEqual([1, 24_000, 16, 8]);
    expect([44, 46, 48, 50].map((at) => view.getInt16(at, true))).toEqual([0, 32767, -32767, 32767]);
  });
});
