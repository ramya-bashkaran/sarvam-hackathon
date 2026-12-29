// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolCall } from "@/lib/sarvam/client";
import type { TutorEvent } from "@/lib/tutor/types";

vi.mock("server-only", () => ({}));

type Op = { table: string; op: "select" | "insert" | "update" | "delete"; payload?: unknown; filters: Record<string, unknown> };
type Round = { text?: string; call?: Omit<ToolCall, "id"> };
const h = vi.hoisted(() => ({
  reader: null as null | { id: string },
  tables: {} as Record<string, unknown>,
  rpc: {} as Record<string, unknown>,
  ops: [] as Op[],
  rpcCalls: [] as [string, Record<string, unknown>][],
  sent: [] as { messages: { content: string }[]; model: string; tools: { name: string }[] }[],
  rounds: [] as Round[],
  fail: null as Error | null,
  json: null as unknown,
}));

vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: {
      from(table: string) {
        const op: Op = { table, op: "select", filters: {} };
        h.ops.push(op);
        const result = () => {
          const value = h.tables[table];
          return { data: typeof value === "function" ? value(op) : (value ?? null), error: null };
        };
        const query: Record<string, unknown> = { maybeSingle: async () => result(), single: async () => result(), then: (done: (v: unknown) => void) => done(result()) };
        for (const name of ["select", "order", "limit"]) query[name] = () => query;
        for (const name of ["insert", "update", "delete"] as const) query[name] = (rows?: unknown) => { op.op = name; op.payload = rows; return query; };
        query.eq = (column: string, value: unknown) => { op.filters[column] = value; return query; };
        query.in = query.eq;
        return query;
      },
      rpc: async (name: string, args: Record<string, unknown>) => { h.rpcCalls.push([name, args]); return { data: h.rpc[name], error: null }; },
    },
  }),
}));
vi.mock("@/lib/sarvam/client", async (original) => ({
  ...(await original<object>()),
  sarvamIsReady: () => true,
  chatJson: async (request: { messages: { content: string }[] }, _name: string, schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown } }) => {
    h.sent.push(request as never);
    const read = schema.safeParse(h.json);
    if (!read.success) throw new SarvamError("invalid");
    return read.data;
  },
  chatStream: async function* (request: { messages: { content: string }[]; model: string; tools: { name: string }[]; onCall?: (call: ToolCall) => void }) {
    h.sent.push(request);
    if (h.fail) throw h.fail;
    const round = h.rounds.shift() ?? {};
    if (round.text) yield round.text;
    if (round.call) request.onCall?.({ id: "call-1", ...round.call });
    return false;
  },
}));

const { POST } = await import("@/app/api/tutor/route");
const session = await import("@/app/api/tutor/session/route");
const { SarvamError } = await import("@/lib/sarvam/client");

const SESSION = "20000000-0000-4000-8000-000000000001";
const BOOK = "10000000-0000-4000-8000-000000000001";
const stored = { id: SESSION, mode: "teach", subject: "Why the sky is blue", book_id: null, chapter_position: null, language: "en", created_at: "2026-12-28T00:00:00Z", updated_at: "2026-12-28T00:00:00Z" };
const CHAPTERS = ["Opening scene.", "The door opened.", "SPOILER the captain did it."];

async function teach(body: object) {
  const response = await POST(new Request("http://x/api/tutor", { method: "POST", body: JSON.stringify({ mode: "teach", subject: "Why the sky is blue", ...body }) }));
  const text = await response.text();
  const events = response.status === 200 ? text.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\ndata: ")[1]) as TutorEvent) : [];
  return { status: response.status, events, response };
}
const saved = (table: string, op: Op["op"] = "insert") => h.ops.filter((o) => o.table === table && o.op === op);
const prompt = () => h.sent[0].messages.map((m) => m.content).join("\n");

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(h, {
    reader: { id: "r1" }, ops: [], rpcCalls: [], sent: [], fail: null,
    rounds: [{ text: "Light scatters." }],
    rpc: { claim_tutor: true, find_passages: [0, 2].map((c) => ({ chapter_position: c, paragraph: 0, content: CHAPTERS[c] })) },
    tables: {
      tutor_sessions: (op: Op) => (op.op === "insert" ? stored : op.op === "delete" ? [{ id: SESSION }] : op.filters.id === SESSION ? stored : null),
      tutor_messages: [],
      tutor_progress: null,
      library_entries: { furthest_chapter: 1, books: { title: "T", author: "A", genre: "mystery", chapter_count: 3 } },
      chapters: [{ position: 0, title: "The Hall" }, { position: 1, title: "The Door" }],
    },
  });
});

describe("a lesson", () => {
  it("streams the lesson as server-sent events and saves both sides", async () => {
    const { status, events, response } = await teach({ message: "Explain it", stage: "intro" });
    expect(status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(events).toEqual([
      { type: "session", sessionId: SESSION },
      { type: "stage", stage: "intro" },
      { type: "text", text: "Light scatters." },
      { type: "done", cut: false },
    ]);
    expect(h.rpcCalls).toContainEqual(["claim_tutor", { what: "tutor" }]);
    expect(saved("tutor_sessions")[0].payload).toEqual({ mode: "teach", subject: "Why the sky is blue", book_id: null, chapter_position: null, language: "en" });
    expect(saved("tutor_messages").map((o) => o.payload)).toEqual([
      { session_id: SESSION, role: "reader", content: "Explain it", sources: [] },
      { session_id: SESSION, role: "bee", stage: "intro", content: "Light scatters.", sources: [] },
    ]);
    expect(saved("tutor_progress")[0].payload).toEqual({ topic: "Why the sky is blue", level: "beginner", quizzes_taken: 0 });
  });

  it("asks a question to answer with a tap, and saves it as text", async () => {
    h.json = { question: "Why does the sky look blue?", options: ["Air scatters blue light most", "The sea reflects up", "Space is blue", "Ozone is blue paint"], answer: "Air scatters blue light most", explanation: "Short waves scatter most." };
    const { events } = await teach({ message: "Quiz me on this.", stage: "quiz", quizCard: true });
    expect(events.map((e) => e.type)).toEqual(["session", "stage", "quiz", "done"]);
    const { quiz } = events.find((e) => e.type === "quiz") as Extract<TutorEvent, { type: "quiz" }>;
    expect(quiz.options![quiz.correctIndex!]).toBe("Air scatters blue light most");
    expect(JSON.stringify(saved("tutor_messages")[1].payload)).toContain("Short waves scatter most.");
    expect(saved("tutor_progress")[0].payload).toMatchObject({ quizzes_taken: 1 });
  });
  it("asks in words when the question can't be used", async () => {
    h.json = { question: "Why does the sky look blue?", options: ["Air", "Air", "Sea", "Paint"], answer: "Air", explanation: "Because." };
    const { events } = await teach({ message: "Quiz me on this.", stage: "quiz", quizCard: true });
    expect(events.map((e) => e.type)).toEqual(["session", "stage", "text", "done"]);
  });
  it("quizzes a reader only on the chapters they have reached", async () => {
    h.json = { question: "Who opened the old door?", options: ["Watson", "Holmes", "A cat", "The wind"], answer: "Holmes", explanation: "He had the key." };
    h.tables.chapters = (op: Op) => (op.filters.position === 1 ? { paragraphs: [CHAPTERS[1]] } : Array.isArray(op.filters.position) ? [{ position: 1, title: "The Door" }] : { paragraphs: [CHAPTERS[2]] });
    await teach({ mode: "book", subject: "T", bookId: BOOK, chapterPosition: 1, message: "Quiz me on this.", stage: "quiz", quizCard: true });
    expect(prompt()).toContain("The door opened.");
    expect(prompt()).not.toContain("SPOILER");
    expect(prompt()).toContain("never tell, hint at or quiz them on anything that happens after that chapter");
  });

  it("can't search the web, and says so instead of making up sources", async () => {
    h.rounds = [{ text: "Let me check. ", call: { name: "search_web", arguments: '{"query":"why is the sky blue"}' } }, { text: "I'm not sure of the year." }];
    const { events } = await teach({ mode: "research" });
    expect(h.sent[0].tools.map((t) => t.name)).toEqual(["evaluate_answer"]);
    expect(prompt()).toContain("You can't search the web");
    expect(events.map((e) => e.type)).toEqual(["session", "text", "tool", "text", "done"]);
    expect(saved("tutor_messages")[0].payload).toMatchObject({ role: "bee", content: "I'm not sure of the year.", sources: [] });
  });

  it("goes on with an earlier lesson, remembering it, and starts no new one", async () => {
    h.tables.tutor_messages = [{ role: "reader", stage: null, content: "Teach me", sources: [] }, { role: "bee", stage: "intro", content: "Sunlight is many colours.", sources: [] }].reverse();
    const { events } = await teach({ sessionId: SESSION, message: "Go on", mode: "research", subject: "Something else" });
    expect(events[0]).toEqual({ type: "session", sessionId: SESSION });
    expect(prompt()).toContain("Why the sky is blue");
    expect(prompt()).toContain("Sunlight is many colours.");
    expect(h.sent[0].messages.at(-1)?.content).toBe("Go on");
    expect(saved("tutor_sessions")).toHaveLength(0);
    expect(saved("tutor_sessions", "update")[0].filters.id).toBe(SESSION);
  });

  it("teaches in the language the reader has just picked, and remembers it", async () => {
    await teach({ sessionId: SESSION, message: "Go on", language: "ta" });
    expect(prompt()).toContain("Answer in this language even when earlier lines");
    expect(prompt()).toMatch(/Tamil/);
    expect(saved("tutor_sessions", "update")[0].payload).toEqual({ subject: "Why the sky is blue", language: "ta" });
  });

  it("counts an answer to a quiz", async () => {
    h.tables.tutor_progress = { id: "p1", quizzes_taken: 2 };
    await teach({ message: "B", stage: "quiz" });
    expect(saved("tutor_progress", "update")[0]).toMatchObject({ payload: { level: "beginner", quizzes_taken: 3 }, filters: { id: "p1" } });
  });
});

describe("a lesson from a book", () => {
  it("only sees chapters the reader has reached", async () => {
    const { status } = await teach({ mode: "book", bookId: BOOK, chapterPosition: 1, message: "What happens?" });
    expect(status).toBe(200);
    expect(prompt()).toContain("Opening scene.");
    expect(prompt()).not.toContain("SPOILER");
    expect(h.rpcCalls.find(([name]) => name === "find_passages")![1].last_chapter).toBe(1);
    expect(saved("tutor_sessions")[0].payload).toMatchObject({ mode: "book", book_id: BOOK, chapter_position: 1 });
  });
  it("is told where to stop in a story that isn't finished", async () => {
    await teach({ mode: "book", bookId: BOOK, chapterPosition: 0, message: "How does it end?" });
    expect(h.sent[0].tools.map((t) => t.name)).toEqual(["evaluate_answer", "get_book_passage"]);
    expect(prompt()).toContain("(Chapter: The Hall)");
    expect(prompt()).toContain('has reached "The Door"');
  });
  it("has nothing to hide once the story is finished, or in a study book", async () => {
    for (const [furthest_chapter, genre] of [[2, "mystery"], [0, "study"]] as const) {
      h.sent = [];
      h.rounds = [{ text: "Yes." }];
      h.tables.library_entries = { furthest_chapter, books: { title: "T", author: "A", genre, chapter_count: 3 } };
      await teach({ mode: "book", bookId: BOOK, chapterPosition: 0, message: "Who wrote it?" });
      expect(prompt()).not.toContain("still reading this story");
    }
  });
  it("refuses a chapter not reached yet, before any cost", async () => {
    expect((await teach({ mode: "book", bookId: BOOK, chapterPosition: 2 })).status).toBe(409);
    expect(h.sent).toHaveLength(0);
    expect(h.rpcCalls.filter(([name]) => name === "claim_tutor")).toHaveLength(0);
  });
  it("needs a book in the library", async () => {
    h.tables.library_entries = null;
    expect((await teach({ mode: "book", bookId: BOOK })).status).toBe(404);
  });
});

describe("limits and problems", () => {
  it("needs a signed-in reader or guest", async () => {
    h.reader = null;
    expect((await teach({})).status).toBe(401);
    expect(h.ops).toHaveLength(0);
  });
  it("rejects nonsense", async () => {
    expect((await teach({ subject: "" })).status).toBe(400);
    expect((await teach({ mode: "book" })).status).toBe(400);
    expect((await teach({ sessionId: "x" })).status).toBe(400);
  });
  it("won't open another reader's lesson", async () => {
    h.tables.tutor_sessions = null;
    expect((await teach({ sessionId: SESSION })).status).toBe(404);
    expect(h.sent).toHaveLength(0);
  });
  it("stops at the daily limit, with nothing made or saved", async () => {
    h.rpc.claim_tutor = false;
    expect((await teach({})).status).toBe(429);
    expect(h.sent).toHaveLength(0);
    expect(saved("tutor_sessions")).toHaveLength(0);
  });
  it("explains a Sarvam failure and saves nothing", async () => {
    h.fail = new SarvamError("busy");
    const { events } = await teach({ message: "Hi" });
    expect(events.at(-1)).toMatchObject({ type: "error", message: expect.stringContaining("lot of readers") });
    expect(saved("tutor_messages")).toHaveLength(0);
  });
});

describe("lessons to come back to", () => {
  const get = (query = "") => session.GET(new Request(`http://x/api/tutor/session${query}`));
  const remove = (query = "") => session.DELETE(new Request(`http://x/api/tutor/session${query}`, { method: "DELETE" }));

  it("lists the latest lessons", async () => {
    h.tables.tutor_sessions = [stored];
    const body = await (await get()).json();
    expect(body.sessions).toEqual([{ id: SESSION, mode: "teach", subject: "Why the sky is blue", bookId: null, chapterPosition: null, language: "en", createdAt: stored.created_at, updatedAt: stored.updated_at }]);
    expect(h.ops[0].filters).toEqual({ user_id: "r1" });
  });
  it("loads one lesson with its lines", async () => {
    h.tables.tutor_messages = [{ id: "m1", role: "bee", stage: "intro", content: "Hello", sources: [], created_at: "2026-12-28T00:00:01Z" }];
    const body = await (await get(`?sessionId=${SESSION}`)).json();
    expect(body.session.id).toBe(SESSION);
    expect(body.messages).toEqual([{ id: "m1", role: "bee", stage: "intro", content: "Hello", sources: [], createdAt: "2026-12-28T00:00:01Z" }]);
  });
  it("clears one lesson", async () => {
    expect(await (await remove(`?sessionId=${SESSION}`)).json()).toEqual({ cleared: true });
    expect(saved("tutor_sessions", "delete")[0].filters).toEqual({ id: SESSION, user_id: "r1" });
    h.tables.tutor_sessions = () => [];
    expect((await remove(`?sessionId=${SESSION}`)).status).toBe(404);
  });
  it("needs a reader and a real lesson", async () => {
    expect((await get("?sessionId=nope")).status).toBe(400);
    expect((await remove()).status).toBe(400);
    h.reader = null;
    expect((await get()).status).toBe(401);
    expect((await remove(`?sessionId=${SESSION}`)).status).toBe(401);
  });
});
