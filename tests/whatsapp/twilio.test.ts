// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  create: vi.fn<(message: Record<string, unknown>) => Promise<{ sid: string }>>(async () => ({ sid: "SM123" })),
  clientArgs: [] as unknown[],
}));

vi.mock("twilio", async (original) => {
  const real = await original<{ default: { validateRequest: unknown; getExpectedTwilioSignature: unknown; twiml: unknown } }>();
  const client = Object.assign(
    (...args: unknown[]) => {
      h.clientArgs = args;
      return { messages: { create: h.create } };
    },
    { validateRequest: real.default.validateRequest, getExpectedTwilioSignature: real.default.getExpectedTwilioSignature, twiml: real.default.twiml },
  );
  return { default: client };
});
const { default: twilio } = await import("twilio");
const { downloadMedia, MediaError, replyXml, sendWhatsApp, validSignature, why } = await import("@/lib/whatsapp/twilio");

const URL_ = "https://readora.example.com/api/whatsapp";
const MEDIA = "https://api.twilio.com/2010-04-01/Accounts/AC1/Messages/MM1/Media/ME1";

beforeEach(() => {
  vi.stubEnv("TWILIO_ACCOUNT_SID", "AC123");
  vi.stubEnv("TWILIO_AUTH_TOKEN", "secret-token");
  vi.stubEnv("TWILIO_WHATSAPP_NUMBER", "+14155238886");
  vi.stubEnv("TWILIO_WEBHOOK_URL", URL_);
  h.create.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("validSignature", () => {
  const params = { MessageSid: "SM1", From: "whatsapp:+919800000001", Body: "hello" };
  const sign = (token: string, url = URL_, body = params) =>
    (twilio as unknown as { getExpectedTwilioSignature: (t: string, u: string, p: object) => string }).getExpectedTwilioSignature(token, url, body);

  it("accepts a request Twilio signed", () => {
    expect(validSignature(sign("secret-token"), params)).toBe(true);
  });
  it("refuses a missing, wrong or forged signature", () => {
    expect(validSignature(null, params)).toBe(false);
    expect(validSignature("nonsense", params)).toBe(false);
    expect(validSignature(sign("another-token"), params)).toBe(false);
    expect(validSignature(sign("secret-token", "https://evil.example.com/api/whatsapp"), params)).toBe(false);
  });
  it("refuses a body that changed after signing", () => {
    expect(validSignature(sign("secret-token"), { ...params, Body: "something else" })).toBe(false);
  });
  it("fails loudly when the token is not set", () => {
    vi.stubEnv("TWILIO_AUTH_TOKEN", "");
    expect(() => validSignature("x", params)).toThrow("TWILIO_AUTH_TOKEN is not set.");
  });
});

describe("downloadMedia", () => {
  const stubFetch = (response: Response | Error) => {
    const fetcher = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(async () => {
      if (response instanceof Error) throw response;
      return response;
    });
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  };

  it("downloads with basic auth and a timeout", async () => {
    const fetcher = stubFetch(new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/ogg" } }));
    const media = await downloadMedia(MEDIA);
    expect([...media.bytes]).toEqual([1, 2, 3]);
    expect(media.type).toBe("audio/ogg");
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe(MEDIA);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("AC123:secret-token").toString("base64")}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it("refuses a file that says it is too big, without reading it", async () => {
    stubFetch(new Response(new Uint8Array(10), { headers: { "content-length": "999" } }));
    await expect(downloadMedia(MEDIA, 100)).rejects.toMatchObject({ reason: "too_large" });
  });
  it("stops a file that grows past the cap", async () => {
    stubFetch(new Response(new Uint8Array(500)));
    await expect(downloadMedia(MEDIA, 100)).rejects.toMatchObject({ reason: "too_large" });
  });
  it("reports a refused or failed download, and says why", async () => {
    const refused = stubFetch(new Response("no", { status: 401 }));
    const error = await downloadMedia(MEDIA).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MediaError);
    expect(why(error)).toContain("status 401");
    expect(refused).toHaveBeenCalledTimes(1);
    stubFetch(new Error("network"));
    await expect(downloadMedia(MEDIA)).rejects.toMatchObject({ reason: "unavailable" });
  });
  it("tries again when Twilio's file isn't ready yet, then gives up", async () => {
    vi.useFakeTimers();
    try {
      const answers = [new Response("no", { status: 404 }), new Response(new Uint8Array([7]))];
      const late = vi.fn(async () => answers.shift());
      vi.stubGlobal("fetch", late);
      const media = downloadMedia(MEDIA);
      await vi.runAllTimersAsync();
      expect([...(await media).bytes]).toEqual([7]);

      const never = stubFetch(new Response("no", { status: 404 }));
      const missing = expect(downloadMedia(MEDIA)).rejects.toThrow("status 404");
      await vi.runAllTimersAsync();
      await missing;
      expect(never).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
  it("never sends the login to anyone but Twilio", async () => {
    const fetcher = stubFetch(new Response("x"));
    for (const url of ["http://api.twilio.com/media", "https://evil.example.com/media", "https://twilio.com.evil.example.com/media"]) {
      await expect(downloadMedia(url)).rejects.toMatchObject({ reason: "unavailable" });
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("sendWhatsApp", () => {
  it("sends a text reply from the bot number to the reader", async () => {
    await expect(sendWhatsApp("+919800000001", { text: "Hello" })).resolves.toBe("SM123");
    expect(h.clientArgs).toEqual(["AC123", "secret-token", { timeout: 15000 }]);
    expect(h.create).toHaveBeenCalledWith({ from: "whatsapp:+14155238886", to: "whatsapp:+919800000001", body: "Hello" });
  });
  it("accepts a bot number that already has the whatsapp prefix", async () => {
    vi.stubEnv("TWILIO_WHATSAPP_NUMBER", "whatsapp:+14155238886");
    await sendWhatsApp("+919800000001", { text: "Hello" });
    expect(h.create.mock.calls[0][0]).toMatchObject({ from: "whatsapp:+14155238886" });
  });
  it("sends a recording on its own, because WhatsApp drops text sent with audio", async () => {
    await sendWhatsApp("+919800000001", { audio: "https://files.example.com/a.mp3" });
    expect(h.create).toHaveBeenCalledWith({ from: "whatsapp:+14155238886", to: "whatsapp:+919800000001", mediaUrl: ["https://files.example.com/a.mp3"] });
  });
  it("cuts a long reply to Twilio's limit", async () => {
    await sendWhatsApp("+919800000001", { text: "word ".repeat(1000) });
    expect((h.create.mock.calls[0][0].body as string).length).toBeLessThanOrEqual(1600);
  });
  it("passes on a failure from Twilio", async () => {
    h.create.mockRejectedValueOnce(new Error("Twilio said no"));
    await expect(sendWhatsApp("+919800000001", { text: "Hello" })).rejects.toThrow("Twilio said no");
  });
});

describe("replyXml", () => {
  it("writes each reply as a plain message, with nothing in it read as markup", () => {
    expect(replyXml(["Tom & Jerry <Media>x</Media>"])).toContain("<Response><Message>Tom &amp; Jerry &lt;Media&gt;x&lt;/Media&gt;</Message></Response>");
  });
  it("is empty when there is nothing to say", () => {
    expect(replyXml([])).toMatch(/<Response\s*\/>$/);
  });
  it("cuts a long reply and drops characters XML can't hold", () => {
    expect(replyXml(["word ".repeat(1000)]).length).toBeLessThan(1700);
    expect(replyXml(["a\u0000b\u0008c"])).toContain("<Message>abc</Message>");
  });
});

describe("why", () => {
  it("names Twilio's code and hides the reader's number", () => {
    expect(why(Object.assign(new Error("The number whatsapp:+919800000001 is unverified."), { code: 21608 }))).toBe("Twilio 21608: The number whatsapp:(number) is unverified.");
    expect(why("odd")).toBe("unknown error");
  });
});
