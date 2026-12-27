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
  media: [] as (string | undefined)[],
  sendFails: false,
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
    sendWhatsApp: async (_phone: string, text: string, mediaUrl?: string) => {
      if (h.sendFails) throw new Error("Twilio is down");
      h.sent.push(text);
      h.media.push(mediaUrl);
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
  transcribe: async (audio: Blob, language: string) => (h.steps.push("transcribe"), h.transcribed.push([audio.size, audio.type, language]), h.transcript),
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
      if (h.streamFails) throw new real.SarvamError("failed");
      yield* h.pieces;
      return false;
    },
  };
});

const { handleMessage } = await import("@/lib/whatsapp/handle");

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
  it("is told when the code failed, or the number belongs to someone else", async () => {
    h.rpc.redeem_whatsapp_code = "invalid";
    await say("link nope", "SM2");
    h.rpc.redeem_whatsapp_code = "taken";
    await say("link AB12CD34", "SM3");
    expect(h.sent[0]).toContain("didn't work");
    expect(h.sent[1]).toContain("already linked");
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
    expect(h.transcribed).toEqual([[4, "audio/ogg", "ta"]]);
    expect(h.checked[0]).toMatchObject({ 2: { question: "ஹோம்ஸ் யார்?", language: "ta" } });
    expect(h.sent).toHaveLength(1);
    expect(h.media).toEqual(["https://files.example.com/reader-1/SM9.mp3?seconds=600"]);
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
    expect(h.checked[0]).toMatchObject({ 2: { language: "ta" } });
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
    expect(h.media).toEqual([undefined]);
    expect(h.spoken).toEqual([]);
  });
  it("gets only the text when Sarvam can't speak", async () => {
    h.speechFails = true;
    await note();
    expect(h.sent).toHaveLength(1);
    expect(h.media).toEqual([undefined]);
    expect(h.uploaded).toEqual([]);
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
    expect(h.media).toEqual([undefined]);
    expect(h.rpcCalls.some(([name]) => name === "whatsapp_voice_allowance")).toBe(false);
  });
});

