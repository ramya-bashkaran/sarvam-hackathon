// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BeeEvent } from "@/lib/bee/types";

const h = vi.hoisted(() => ({ reader: null as null | { id: string }, tables: {} as Record<string, unknown>, rpc: {} as Record<string, unknown>, saved: [] as [string, unknown][], rpcCalls: [] as [string, Record<string, unknown>][], sent: [] as { messages: { content: string }[] }[], reply: ["Fine [1]."], fail: null as Error | null }));

vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: {
      from(table: string) {
        const filters: Record<string, unknown> = {};
        const result = () => {
          const value = h.tables[table];
          return { data: typeof value === "function" ? value(filters) : (value ?? null), error: null };
        };
        const query: Record<string, unknown> = {
          insert: async (rows: unknown) => { h.saved.push([table, rows]); return { error: null }; },
          maybeSingle: async () => result(),
          then: (done: (v: unknown) => void) => done(result()),
        };
        for (const name of ["select", "order", "limit"]) query[name] = () => query;
        query.eq = (column: string, value: unknown) => { filters[column] = value; return query; };
        return query;
      },
      rpc: async (name: string, args: Record<string, unknown>) => { h.rpcCalls.push([name, args]); return { data: h.rpc[name], error: null }; },
    },
  }),
}));
vi.mock("@/lib/sarvam/client", async (original) => ({
  ...(await original<object>()),
  sarvamIsReady: () => true,
  chatStream: async function* (request: { messages: { content: string }[] }) {
    h.sent.push(request);
    if (h.fail) throw h.fail;
    yield* h.reply;
    return false;
  },
}));
vi.mock("@/lib/sarvam/translate", () => ({ translate: async (text: string, target: string) => `${target}:${text.length}` }));

const { POST } = await import("@/app/api/bee/route");
const { SarvamError } = await import("@/lib/sarvam/client");
const bookId = "10000000-0000-4000-8000-000000000001";
const CHAPTERS = ["Opening scene.", "The door opened.", "SPOILER the captain did it."];

async function ask(body: object) {
  const response = await POST(new Request("http://x/api/bee", { method: "POST", body: JSON.stringify({ bookId, chapter: 1, action: "ask", question: "What about the captain?", ...body }) }));
  const text = await response.text();
  return { status: response.status, events: response.status === 200 ? text.trim().split("\n").map((l) => JSON.parse(l) as BeeEvent) : [], text };
}
const prompt = () => h.sent[0].messages.map((m) => m.content).join("\n");

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(h, {
    reader: { id: "r1" }, saved: [], rpcCalls: [], sent: [], reply: ["Fine ", "[1] [42]."], fail: null,
    tables: {
      library_entries: { furthest_chapter: 1, books: { title: "T", author: "A", genre: "mystery", chapter_count: 3 } },
      chapters: (f: { position: number }) => ({ title: `C${f.position}`, paragraphs: [CHAPTERS[f.position]] }),
      bee_messages: [], profiles: { level: "beginner" },
    },
    // Returns a later chapter on purpose, to prove the server filters it even if the database didn't.
    rpc: { use_ai_allowance: 59, find_passages: [0, 2].map((c) => ({ chapter_position: c, paragraph: 0, content: CHAPTERS[c] })) },
  });
});

describe("spoilers", () => {
  it("never sends later chapters", async () => {
    const { status } = await ask({});
    expect(status).toBe(200);
    expect(prompt()).toContain("Opening scene.");
    expect(prompt()).not.toContain("SPOILER");
    expect(h.rpcCalls.find(([n]) => n === "find_passages")![1].last_chapter).toBe(1);
  });
  it("refuses a chapter the reader hasn't reached, before any cost", async () => {
    expect((await ask({ chapter: 2 })).status).toBe(409);
    expect(h.sent).toHaveLength(0);
    expect(h.rpcCalls).toHaveLength(0);
  });
  it("includes later chapters when the reader allows spoilers", async () => {
    await ask({ wholeBook: true });
    expect(prompt()).toContain("SPOILER");
  });
});

describe("answers", () => {
  it("streams, then saves both sides with only the passages used", async () => {
    const { events } = await ask({});
    expect(events.map((e) => e.type)).toEqual(["sources", "text", "text", "done"]);
    const rows = h.saved[0][1] as object[];
    expect(Object.keys(rows[0]).sort()).toEqual(Object.keys(rows[1]).sort());
    expect(h.saved).toMatchObject([["bee_messages", [{ role: "reader", content: "What about the captain?" }, { role: "bee", sources: [{ label: 1, chapter: 0 }] }]]]);
  });
  it("pays for a summary once", async () => {
    await ask({ action: "summarise", question: "" });
    expect(h.saved.map(([t]) => t)).toEqual(["bee_messages", "chapter_summaries"]);
    Object.assign(h.tables, { chapter_summaries: { content: "Saved [1]", sources: [] } });
    h.sent = [];
    const { events } = await ask({ action: "summarise", question: "" });
    expect(events[1]).toEqual({ type: "text", text: "Saved [1]" });
    expect(h.sent).toHaveLength(0);
  });
  it("translates each way, in pieces Mayura accepts", async () => {
    const english = await ask({ action: "translate", question: "", quote: "Hello there. ".repeat(140).trim() });
    const pieces = english.events.flatMap((e) => (e.type === "text" ? [e.text.trim()] : []));
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((p) => p.startsWith("ta-IN:") && Number(p.split(":")[1]) <= 1000)).toBe(true);
    expect((await ask({ action: "translate", question: "", quote: "மழை பெய்தது" })).text).toContain("en-IN");
  });
});

describe("limits and problems", () => {
  it("needs a signed-in reader", async () => { h.reader = null; expect((await ask({})).status).toBe(401); });
  it("needs a book in the reader's library", async () => { h.tables.library_entries = null; expect((await ask({})).status).toBe(404); });
  it("rejects nonsense", async () => expect((await ask({ bookId: "x" })).status).toBe(400));
  it("stops at the daily limit", async () => {
    h.rpc.use_ai_allowance = -1;
    expect((await ask({})).status).toBe(429);
    expect(h.sent).toHaveLength(0);
  });
  it("explains a Sarvam failure and saves nothing", async () => {
    h.fail = new SarvamError("busy");
    const { events } = await ask({});
    expect(events.at(-1)).toMatchObject({ type: "error", message: expect.stringContaining("lot of readers") });
    expect(h.saved).toHaveLength(0);
  });
});
