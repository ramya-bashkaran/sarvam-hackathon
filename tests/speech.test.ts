import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import names from "@/lib/sarvam/names.json";
import { speak } from "@/lib/sarvam/speech";

const fetchMock = vi.fn();
const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
const sound = () => Response.json({ audios: [Buffer.from("sound").toString("base64")] });
beforeEach(() => {
  vi.stubEnv("SARVAM_API_KEY", "key");
  fetchMock.mockReset().mockImplementation(async () => sound());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllEnvs());

describe("Saying names", () => {
  it("sends the list of names when there is one, and nothing when there isn't", async () => {
    await speak("Hello", "en", "someone");
    vi.stubEnv("SARVAM_DICTIONARY_ID", "p_5cb7faa6");
    await speak("Hello", "en", "someone");
    expect(sent().map((s) => s.dict_id)).toEqual([undefined, "p_5cb7faa6"]);
  });
  it("still speaks when Sarvam doesn't know the list", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SARVAM_DICTIONARY_ID", "p_00000000");
    fetchMock.mockImplementationOnce(async () => new Response("{}", { status: 404 }));
    expect(Buffer.from(await speak("Hello", "en", "someone")).toString()).toBe("sound");
    expect(sent()).toHaveLength(2);
    expect(sent()[1]).not.toHaveProperty("dict_id");
  });
  it("keeps the list inside Sarvam's limits, with Tamil written in Tamil", () => {
    for (const list of Object.values(names.pronunciations)) expect(Object.keys(list).length).toBeLessThanOrEqual(100);
    for (const said of Object.values(names.pronunciations["ta-IN"])) expect(said).toMatch(/^[\p{Script=Tamil}\p{M} ]+$/u);
  });
});
