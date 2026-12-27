// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  valid: true,
  checked: [] as [string | null, Record<string, string>][],
  handled: [] as unknown[],
  later: [] as (() => unknown)[],
  within: 0,
  restDone: false,
}));

vi.mock("next/server", () => ({ after: (task: () => unknown) => h.later.push(task) }));
vi.mock("@/lib/whatsapp/twilio", () => ({
  validSignature: (signature: string | null, params: Record<string, string>) => (h.checked.push([signature, params]), h.valid),
  replyXml: (texts: string[]) => `<Response>${texts.map((t) => `<Message>${t}</Message>`).join("")}</Response>`,
}));
vi.mock("@/lib/whatsapp/handle", () => ({
  handleMessage: async (message: unknown) => void h.handled.push(message),
  replyWithin: async (message: unknown, milliseconds: number) => {
    h.handled.push(message);
    h.within = milliseconds;
    return { texts: ["Hello"], rest: Promise.resolve().then(() => { h.restDone = true; }) };
  },
}));

const { POST } = await import("@/app/api/whatsapp/route");

const post = (fields: Record<string, string>, headers: Record<string, string> = { "x-twilio-signature": "sig" }) =>
  POST(new Request("http://local/api/whatsapp", { method: "POST", headers, body: new URLSearchParams(fields) }));
const fields = { MessageSid: "SM1", From: "whatsapp:+919800000001", Body: "Who is Holmes?" };

beforeEach(() => {
  Object.assign(h, { valid: true, checked: [], handled: [], later: [], within: 0, restDone: false });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("the WhatsApp webhook", () => {
  it("rejects a request Twilio did not sign, and does nothing", async () => {
    h.valid = false;
    const response = await post(fields);
    expect(response.status).toBe(403);
    expect(h.later).toEqual([]);
    expect(h.handled).toEqual([]);
  });
  it("rejects a request with no signature", async () => {
    h.valid = false;
    expect((await post(fields, {})).status).toBe(403);
    expect(h.checked[0][0]).toBeNull();
  });
  it("checks the signature against the form fields Twilio sent", async () => {
    await post(fields);
    expect(h.checked[0]).toEqual(["sig", fields]);
  });
  it("answers Twilio at once with an empty reply, and does the work afterwards", async () => {
    const response = await post(fields);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/xml");
    expect(await response.text()).toBe("<Response></Response>");
    expect(h.handled).toEqual([]);
    await h.later[0]();
    expect(h.handled).toEqual([{ sid: "SM1", phone: "+919800000001", body: "Who is Holmes?" }]);
  });
  it("refuses a message with no sender or id", async () => {
    expect((await post({ ...fields, From: "nonsense" })).status).toBe(400);
    expect((await post({ From: fields.From })).status).toBe(400);
    expect(h.later).toEqual([]);
  });

  it("passes a voice note on, and nothing else that was attached", async () => {
    const note = { NumMedia: "1", MediaUrl0: "https://api.twilio.com/media/ME1", MediaContentType0: "audio/ogg" };
    await post({ ...fields, Body: "", ...note });
    await post({ ...fields, MessageSid: "SM2", NumMedia: "1", MediaUrl0: "https://api.twilio.com/media/ME2", MediaContentType0: "image/jpeg" });
    await h.later[0]();
    await h.later[1]();
    expect(h.handled).toEqual([
      { sid: "SM1", phone: "+919800000001", body: "", media: { url: "https://api.twilio.com/media/ME1", type: "audio/ogg" } },
      { sid: "SM2", phone: "+919800000001", body: "Who is Holmes?", otherFile: true },
    ]);
  });
  it("puts the reply in this answer when TWILIO_REPLY is webhook, well inside Twilio's 15 seconds", async () => {
    vi.stubEnv("TWILIO_REPLY", "webhook");
    const response = await post(fields);
    expect(await response.text()).toBe("<Response><Message>Hello</Message></Response>");
    expect(h.within).toBeLessThanOrEqual(13_000);
    // Anything unfinished keeps running after the answer.
    await h.later[0]();
    expect(h.restDone).toBe(true);
  });
});
