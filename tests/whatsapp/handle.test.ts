// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { oggNote } from "./ogg";

const READER = "reader-1";
const BOOK_A = "3f0c8a52-7c1e-4a57-9f0e-1f2d3c4b5a61";
const BOOK_B = "3f0c8a52-7c1e-4a57-9f0e-1f2d3c4b5a62";
const PHONE = "+919800000001";

const h = vi.hoisted(() => ({
  rpc: {} as Record<string, unknown>,
  rpcCalls: [] as [string, Record<string, unknown>][],
  tables: {} as Record<string, unknown>,
  saved: [] as [string, unknown][],
  updated: [] as [string, unknown][],
  sent: [] as string[],
  media: [] as string[],
  order: [] as string[],
  sendFails: false,
  audioFails: false,
  chatTakes: 0,
  note: null as null | { bytes: Uint8Array; type: string } | "too_large",
  transcript: "Who is Holmes?",
  transcribed: [] as unknown[],
  spoken: [] as unknown[],
  speechFails: false,
  existing: [] as { name: string }[],
  removed: [] as unknown[],
  uploaded: [] as unknown[],
  ready: true,
  steps: [] as string[],
  checked: [] as unknown[],
  prepared: [] as unknown[],
  streamed: [] as unknown[],
  pieces: [] as string[],
  streamFails: false,
  readingProblem: null as null | { status: number; message: string },
}));

function query(table: string) {
  const result = { data: h.tables[table] ?? null, error: null };
  const q: Record<string, unknown> = { then: (done: (v: unknown) => void) => done(result), maybeSingle: async () => result };
  for (const step of ["select", "eq", "order", "limit"]) q[step] = () => q;
  q.insert = async (rows: unknown) => (h.saved.push([table, rows]), { error: null });
  q.update = (row: unknown) => (h.updated.push([table, row]), { eq: async () => ({ error: null }) });
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: query,
    storage: {
      from: (bucket: string) => ({
        list: async () => ({ data: h.existing, error: null }),
        remove: async (paths: string[]) => (h.removed.push(paths), { data: null, error: null }),
        upload: async (path: string, _bytes: unknown, options: unknown) => (h.uploaded.push([bucket, path, options]), { error: null }),
        createSignedUrl: async (path: string, seconds: number) => ({ data: { signedUrl: `https://files.example.com/${path}?seconds=${seconds}` }, error: null }),
      }),
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      h.rpcCalls.push([name, args]);
      h.steps.push(name);
      return { data: h.rpc[name], error: null };
    },
  }),
}));
vi.mock("@/lib/whatsapp/twilio", async (original) => {
  const real = await original<typeof import("@/lib/whatsapp/twilio")>();
  return {
    ...real,
    sendWhatsApp: async (_phone: string, message: { text: string } | { audio: string }) => {
      if (h.sendFails) throw new Error("Twilio is down");
      if ("audio" in message && h.audioFails) throw new Error("Twilio can't send audio");
      h.order.push("audio" in message ? "audio" : "text");
      if ("audio" in message) h.media.push(message.audio);
      else h.sent.push(message.text);
      return "SMx";
    },
    downloadMedia: async () => {
      if (h.note === "too_large") throw new real.MediaError("too_large");
      if (!h.note) throw new real.MediaError("unavailable");
      return h.note;
    },
  };
});
vi.mock("@/lib/sarvam/listen", () => ({
  transcribe: async (audio: Blob, language: string, names: string[]) => (h.steps.push("transcribe"), h.transcribed.push([audio.size, audio.type, language, names]), h.transcript),
}));
vi.mock("@/lib/sarvam/speech", async (original) => {
  const real = await original<typeof import("@/lib/sarvam/speech")>();
  return {
    ...real,
    speak: async (text: string, language: string, speaker: string) => {
      h.steps.push("speak");
      h.spoken.push([text, language, speaker]);
      if (h.speechFails) throw new Error("Sarvam speech is down");
      return new Uint8Array([1, 2, 3]);
    },
  };
});
vi.mock("@/lib/bee/prepare", async (original) => {
  const real = await original<typeof import("@/lib/bee/prepare")>();
  return {
    ...real,
    checkReading: async (...args: unknown[]) => {
      h.checked.push(args);
      if (h.readingProblem) throw new real.BeeProblem(h.readingProblem.status, h.readingProblem.message);
      return { furthest: 2, book: { title: "A Study in Scarlet", author: "Doyle", genre: "mystery", chapter_count: 14 } };
    },
    prepareChat: async (...args: unknown[]) => {
      h.prepared.push(args);
      return { chat: { model: "sarvam-105b-conversations", maxTokens: 1000, messages: [] }, sources: [{ label: 1, chapter: 2, paragraph: 0 }], partial: false };
    },
  };
});
vi.mock("@/lib/sarvam/client", async (original) => {
  const real = await original<typeof import("@/lib/sarvam/client")>();
  return {
    ...real,
    sarvamIsReady: () => h.ready,
    chatStream: async function* (request: unknown) {
      h.steps.push("chat");
      h.streamed.push(request);
      if (h.chatTakes) await new Promise((done) => setTimeout(done, h.chatTakes));
      if (h.streamFails) throw new real.SarvamError("failed");
      yield* h.pieces;
      return false;
    },
  };
});

const { handleMessage, replyWithin } = await import("@/lib/whatsapp/handle");

const entry = (bookId: string, title: string, furthest: number, openedAt: string | null) => ({ book_id: bookId, furthest_chapter: furthest, last_opened_at: openedAt, books: { title } });
const say = (body: string, sid = "SM1") => handleMessage({ sid, phone: PHONE, body });

beforeEach(() => {
  Object.assign(h, {
    rpc: { whatsapp_first_time: true, whatsapp_chat_allowance: true, whatsapp_speech_allowance: true, whatsapp_voice_allowance: true, redeem_whatsapp_code: "ok" },
    rpcCalls: [],
    tables: {
      whatsapp_links: { user_id: READER, book_id: null },
      library_entries: [entry(BOOK_A, "A Study in Scarlet", 2, "2026-12-26T10:00:00Z"), entry(BOOK_B, "The Happy Prince", 5, "2026-12-27T10:00:00Z")],
      profiles: { level: "beginner" },
    },
    saved: [],
    updated: [],
    sent: [],
    media: [],
    order: [],
    audioFails: false,
    chatTakes: 0,
    note: { bytes: new Uint8Array([1, 2, 3, 4]), type: "audio/ogg" },
    transcript: "Who is Holmes?",
    transcribed: [],
    spoken: [],
    speechFails: false,
    existing: [],
    removed: [],
    uploaded: [],
    sendFails: false,
    ready: true,
    steps: [],
    checked: [],
    prepared: [],
    streamed: [],
    pieces: ["Holmes is a ", "detective [1]."],
    streamFails: false,
    readingProblem: null,
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("a message that was seen before", () => {
  it("is ignored", async () => {
    h.rpc.whatsapp_first_time = false;
    await say("Who is Holmes?");
    expect(h.sent).toEqual([]);
    expect(h.steps).toEqual(["whatsapp_first_time"]);
  });
});

describe("a number that is not linked", () => {
  beforeEach(() => {
    h.tables.whatsapp_links = null;
  });
  it("is asked to link, and nothing is sent to Sarvam", async () => {
    await say("Who is Holmes?");
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toContain("link CODE");
    expect(h.streamed).toEqual([]);
    expect(h.saved).toEqual([]);
  });
  it("links with a code", async () => {
    await say("link ab12cd34");
    expect(h.rpcCalls.find(([name]) => name === "redeem_whatsapp_code")?.[1]).toEqual({ code: "ab12cd34", phone_number: PHONE });
    expect(h.sent[0]).toContain("linked");
  });
  it("is told when the code failed", async () => {
    h.rpc.redeem_whatsapp_code = "invalid";
    await say("link nope", "SM2");
    expect(h.sent[0]).toContain("didn't work");
  });
  it("can't pick or list books", async () => {
    await say("book", "SM2");
    await say("2", "SM3");
    expect(h.sent.every((text) => text.includes("link CODE"))).toBe(true);
  });
});

describe("a text question from a linked reader", () => {
  it("is answered from the reader's most recently opened book, at their furthest chapter", async () => {
    await say("Who is Holmes?");
    const [, readerId, request] = h.checked[0] as [unknown, string, Record<string, unknown>];
    expect(readerId).toBe(READER);
    expect(request).toMatchObject({ bookId: BOOK_B, chapter: 5, action: "ask", question: "Who is Holmes?", wholeBook: false, language: "en" });
    expect(h.prepared).toHaveLength(1);
    // Search by meaning needs a signed-in reader, so it isn't tried.
    expect((h.prepared[0] as unknown[])[5]).toBe(true);
    expect(h.sent).toEqual(["Holmes is a detective.\n\nFrom chapter 3"]);
  });
  it("saves both lines for that reader, book and chapter", async () => {
    await say("Who is Holmes?");
    const [table, rows] = h.saved[0] as [string, Record<string, unknown>[]];
    expect(table).toBe("bee_messages");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ user_id: READER, book_id: BOOK_B, chapter_position: 5, role: "reader", action: "ask", content: "Who is Holmes?" });
    expect(rows[1]).toMatchObject({ user_id: READER, book_id: BOOK_B, chapter_position: 5, role: "bee", content: "Holmes is a detective [1].", sources: [{ label: 1, chapter: 2, paragraph: 0 }] });
  });
  it("uses up the reader's daily allowance before asking Sarvam", async () => {
    await say("Who is Holmes?");
    expect(h.steps).toEqual(["whatsapp_first_time", "whatsapp_chat_allowance", "chat"]);
    expect(h.rpcCalls[1][1]).toEqual({ reader: READER });
  });
  it("uses the book the reader chose, and falls back when it is gone", async () => {
    h.tables.whatsapp_links = { user_id: READER, book_id: BOOK_A };
    await say("Who is Holmes?");
    expect(h.checked[0]).toMatchObject({ 2: { bookId: BOOK_A, chapter: 2 } });
    h.tables.whatsapp_links = { user_id: READER, book_id: "3f0c8a52-7c1e-4a57-9f0e-1f2d3c4b5aff" };
    await say("And Watson?", "SM2");
    expect(h.checked[1]).toMatchObject({ 2: { bookId: BOOK_B } });
  });
  it("answers in Tamil to a Tamil question", async () => {
    await say("ஹோம்ஸ் யார்?");
    expect(h.checked[0]).toMatchObject({ 2: { language: "ta" } });
  });
  it("does nothing for an empty message", async () => {
    await say("   ");
    expect(h.sent).toEqual([]);
    expect(h.streamed).toEqual([]);
  });
  it("tells a reader with no books", async () => {
    h.tables.library_entries = [];
    await say("Who is Holmes?");
    expect(h.sent[0]).toContain("don't have any books");
    expect(h.streamed).toEqual([]);
  });
});

describe("things that go wrong", () => {
  it("turns the spoiler limit into a friendly message, without asking Sarvam", async () => {
    h.readingProblem = { status: 409, message: "You haven't reached that chapter yet, so BookieBee won't spoil it." };
    await say("Who did it?");
    expect(h.sent).toEqual(["You haven't reached that chapter yet, so BookieBee won't spoil it."]);
    expect(h.streamed).toEqual([]);
    expect(h.saved).toEqual([]);
  });
  it("says so when the daily limit is used up, without asking Sarvam", async () => {
    h.rpc.whatsapp_chat_allowance = false;
    await say("Who is Holmes?");
    expect(h.sent[0]).toContain("today's limit");
    expect(h.streamed).toEqual([]);
    expect(h.saved).toEqual([]);
  });
  it("sends a short apology when Sarvam fails, and saves nothing", async () => {
    h.streamFails = true;
    await say("Who is Holmes?");
    expect(h.sent).toEqual(["Sorry, something went wrong. Please try again in a moment."]);
    expect(h.saved).toEqual([]);
  });
  it("apologises in Tamil to a Tamil reader", async () => {
    h.streamFails = true;
    await say("ஹோம்ஸ் யார்?");
    expect(h.sent[0]).toMatch(/\p{Script=Tamil}/u);
  });
  it("apologises when Sarvam is not set up", async () => {
    h.ready = false;
    await say("Who is Holmes?");
    expect(h.sent[0]).toContain("Sorry");
    expect(h.streamed).toEqual([]);
  });
  it("apologises when Sarvam answers with nothing", async () => {
    h.pieces = ["  "];
    await say("Who is Holmes?");
    expect(h.sent[0]).toContain("Sorry");
    expect(h.saved).toEqual([]);
  });
  it("never throws, even when Twilio is down", async () => {
    h.sendFails = true;
    await expect(say("Who is Holmes?")).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith("The WhatsApp apology failed", "Twilio is down");
  });
  it("keeps the question out of the server log", async () => {
    h.streamFails = true;
    await say("My private question");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private");
  });
});

describe("switching books", () => {
  it("lists the reader's own books, in order, with the current one marked", async () => {
    await say("book");
    expect(h.sent[0]).toBe("Your books:\n1. A Study in Scarlet\n2. The Happy Prince (current)\n\nReply with a number to switch.");
  });
  it("saves the choice for that reader", async () => {
    await say("1");
    expect(h.updated).toEqual([["whatsapp_links", { book_id: BOOK_A }]]);
    expect(h.sent[0]).toBe('Now talking about "A Study in Scarlet".');
  });
  it("shows the list again for a number that is not on it", async () => {
    await say("9");
    expect(h.updated).toEqual([]);
    expect(h.sent[0]).toContain("I don't have a book with that number.");
    expect(h.sent[0]).toContain("Your books:");
  });
});

describe("a voice note from a linked reader", () => {
  const note = (sid = "SM9") => handleMessage({ sid, phone: PHONE, body: "", media: { url: "https://api.twilio.com/media/ME1", type: "audio/ogg" } });
  beforeEach(() => {
    h.tables.profiles = { level: "beginner", language: "ta" };
    h.transcript = "ஹோம்ஸ் யார்?";
  });

  it("is transcribed in the profile language, answered, and sent back with a voice reply", async () => {
    await note();
    expect(h.transcribed).toEqual([[4, "audio/ogg", "ta", ["A Study in Scarlet", "Doyle"]]]);
    expect(h.checked.at(-1)).toMatchObject({ 2: { question: "ஹோம்ஸ் யார்?", language: "ta" } });
    expect(h.sent).toHaveLength(1);
    expect(h.media).toEqual(["https://files.example.com/reader-1/SM9.mp3?seconds=600"]);
    // On their own and text first, because WhatsApp drops text sent along with audio.
    expect(h.order).toEqual(["text", "audio"]);
    expect(h.uploaded).toEqual([["whatsapp-voice", "reader-1/SM9.mp3", { contentType: "audio/mpeg", upsert: true }]]);
    expect(h.spoken).toHaveLength(1);
    expect(h.spoken[0]).toMatchObject({ 1: "ta" });
    expect(h.steps).toEqual(["whatsapp_first_time", "whatsapp_speech_allowance", "transcribe", "whatsapp_chat_allowance", "chat", "whatsapp_voice_allowance", "speak"]);
    expect(h.rpcCalls[1][1]).toEqual({ reader: READER });
  });
  it("answers in the language the reader spoke, when it is not the profile language", async () => {
    h.tables.profiles = { level: "beginner", language: "en" };
    h.transcript = "ஹோம்ஸ் யார்?";
    await note();
    expect(h.checked.at(-1)).toMatchObject({ 2: { language: "ta" } });
  });
  it("removes the reader's older voice replies before saving the new one", async () => {
    h.existing = [{ name: "SM1.mp3" }, { name: "SM2.mp3" }];
    await note();
    expect(h.removed).toEqual([["reader-1/SM1.mp3", "reader-1/SM2.mp3"]]);
    expect(h.uploaded).toHaveLength(1);
  });
  it("gets only the text when the voice allowance is used up", async () => {
    h.rpc.whatsapp_voice_allowance = false;
    await note();
    expect(h.sent).toHaveLength(1);
    expect(h.media).toEqual([]);
    expect(h.spoken).toEqual([]);
  });
  it("gets only the text when Sarvam can't speak", async () => {
    h.speechFails = true;
    await note();
    expect(h.sent).toHaveLength(1);
    expect(h.media).toEqual([]);
    expect(h.uploaded).toEqual([]);
  });
  it("keeps its text, and gets no apology, when the recording can't be sent", async () => {
    h.audioFails = true;
    await note();
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toContain("Holmes");
  });
  it("is told when nothing was heard, without asking Sarvam to answer", async () => {
    h.transcript = "";
    await note();
    expect(h.sent).toHaveLength(1);
    expect(h.streamed).toEqual([]);
  });
  it("is told when the note is too large, and nothing is transcribed", async () => {
    h.note = "too_large";
    await note();
    expect(h.sent).toHaveLength(1);
    expect(h.transcribed).toEqual([]);
    expect(h.streamed).toEqual([]);
  });
  it("is told when the note is longer than 30 seconds, and nothing is transcribed", async () => {
    h.note = { bytes: oggNote(45), type: "audio/ogg" };
    await note();
    expect(h.sent).toHaveLength(1);
    expect(h.transcribed).toEqual([]);
    expect(h.rpcCalls.some(([name]) => name === "whatsapp_speech_allowance")).toBe(false);
  });
  it("is told when the speech limit is used up, and nothing is transcribed", async () => {
    h.rpc.whatsapp_speech_allowance = false;
    await note();
    expect(h.sent[0]).toContain("வரம்பை");
    expect(h.transcribed).toEqual([]);
  });
  it("apologises when the note can't be fetched", async () => {
    h.note = null;
    await note();
    expect(h.sent).toHaveLength(1);
    expect(h.streamed).toEqual([]);
  });
  it("is not answered twice", async () => {
    h.rpc.whatsapp_first_time = false;
    await note();
    expect(h.sent).toEqual([]);
    expect(h.transcribed).toEqual([]);
  });
});

describe("a text question", () => {
  it("never gets a voice reply", async () => {
    await say("Who is Holmes?");
    expect(h.spoken).toEqual([]);
    expect(h.uploaded).toEqual([]);
    expect(h.media).toEqual([]);
    expect(h.rpcCalls.some(([name]) => name === "whatsapp_voice_allowance")).toBe(false);
  });
});


describe("short messages that aren't questions", () => {
  it("says hello and explains itself, without using Sarvam", async () => {
    await say("hi");
    expect(h.sent[0]).toContain('"The Happy Prince"');
    expect(h.sent[0]).toContain('Send "book"');
    expect(h.streamed).toEqual([]);
  });
  it("follows the profile language, because a command doesn't show one", async () => {
    h.tables.profiles = { level: "beginner", language: "ta" };
    await say("help");
    await say("book", "SM2");
    expect(h.sent[0]).toMatch(/\p{Script=Tamil}/u);
    expect(h.sent[1]).toContain("உங்கள் புத்தகங்கள்");
  });
  it("answers a question in its own language, whatever the profile says", async () => {
    h.tables.profiles = { level: "beginner", language: "ta" };
    await say("Who is Holmes?");
    expect(h.checked[0]).toMatchObject({ 2: { language: "en" } });
  });
  it("says it can't open a picture", async () => {
    await handleMessage({ sid: "SM1", phone: PHONE, body: "", otherFile: true });
    expect(h.sent[0]).toContain("can't open pictures");
    expect(h.streamed).toEqual([]);
  });
  it("answers the words that came with a picture", async () => {
    await handleMessage({ sid: "SM1", phone: PHONE, body: "Who is Holmes?", otherFile: true });
    expect(h.sent[0]).toContain("Holmes is a detective");
  });
});

describe("a reply that goes back inside Twilio's own request", () => {
  const ask = (body: string, media?: { url: string; type: string }) => replyWithin({ sid: "SM1", phone: PHONE, body, media }, 40);

  it("holds the whole answer, and sends nothing of its own", async () => {
    const { texts, rest } = await ask("Who is Holmes?");
    await rest;
    expect(texts).toEqual(["Holmes is a detective.\n\nFrom chapter 3"]);
    expect(h.order).toEqual([]);
    expect(h.rpcCalls.some(([name]) => name === "keep_whatsapp_reply")).toBe(false);
  });
  it("answers a voice note in text only, because there is no time to record", async () => {
    const { texts } = await ask("", { url: "https://api.twilio.com/media/ME1", type: "audio/ogg" });
    expect(texts).toHaveLength(1);
    expect(h.spoken).toEqual([]);
    expect(h.uploaded).toEqual([]);
  });
  it("says it is still thinking when the answer is slow, and keeps the answer for later", async () => {
    h.chatTakes = 80;
    const { texts, rest } = await ask("Who is Holmes?");
    expect(texts[0]).toContain('Send "answer"');
    const kept = () => h.rpcCalls.filter(([name]) => name === "keep_whatsapp_reply").map(([, args]) => args);
    expect(kept()).toEqual([{ reader: READER, answer: null }]);
    await rest;
    expect(kept()[1]).toEqual({ reader: READER, answer: "Holmes is a detective.\n\nFrom chapter 3" });
    expect(h.saved).toHaveLength(1);
  });
  it("keeps the apology when a slow answer fails", async () => {
    h.chatTakes = 80;
    h.streamFails = true;
    await (await ask("Who is Holmes?")).rest;
    expect(h.rpcCalls.at(-1)?.[1]).toMatchObject({ answer: expect.stringContaining("Sorry") });
  });
  it("gives nothing for a message that was already answered", async () => {
    h.rpc.whatsapp_first_time = false;
    expect((await ask("Who is Holmes?")).texts).toEqual([]);
  });
});

describe('"answer"', () => {
  it("hands over the late answer", async () => {
    h.rpc.take_whatsapp_reply = [{ state: "ready", answer: "Holmes is a detective." }];
    await say("answer");
    expect(h.sent).toEqual(["Holmes is a detective."]);
    expect(h.rpcCalls.at(-1)).toEqual(["take_whatsapp_reply", { reader: READER }]);
    expect(h.streamed).toEqual([]);
  });
  it("says when it isn't ready, or when nothing is waiting", async () => {
    h.rpc.take_whatsapp_reply = [{ state: "waiting", answer: null }];
    await say("answer");
    h.rpc.take_whatsapp_reply = [{ state: "none", answer: null }];
    await say("answer", "SM2");
    expect(h.sent[0]).toContain("Still thinking");
    expect(h.sent[1]).toContain("No answer is waiting");
  });
});
