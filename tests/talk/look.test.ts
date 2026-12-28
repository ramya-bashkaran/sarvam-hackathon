// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shortPassage } from "@/lib/talk/look";

const TALK = "3f0c8a52-7c1e-4a57-9f0e-1f2d3c4b5a69";
const h = vi.hoisted(() => ({ rpc: [] as [string, Record<string, unknown>][], filters: [] as unknown[][], claim: [] as unknown[], found: [] as unknown[], entry: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, values: Record<string, unknown>) => (h.rpc.push([name, values]), { data: name === "claim_book_lookup" ? h.claim : h.found, error: null }),
    from: () => {
      const query: Record<string, unknown> = {};
      for (const step of ["select", "match", "order", "limit", "eq"]) query[step] = (...values: unknown[]) => (h.filters.push(values), query);
      query.maybeSingle = async () => ({ data: h.entry, error: null });
      return query;
    },
  }),
}));
const { POST } = await import("@/app/api/voice/book/route");

const look = (body: unknown = { talk: TALK, words: "sleeping tree" }, authorization: string | null = "Bearer the-secret") =>
  POST(new Request("http://local/", { method: "POST", body: JSON.stringify(body), headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  h.rpc = [];
  h.filters = [];
  h.claim = [{ reader: "asha", book: "fables", chapter: 1 }];
  h.found = [{ chapter_position: 0, content: "He slept under a tree." }, { chapter_position: 1, content: "The tree was old." }];
  h.entry = { furthest_chapter: 1, books: { title: "Fables", author: "", genre: "children", chapter_count: 3 } };
  vi.stubEnv("SARVAM_TOOL_SECRET", "the-secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("looking in the book during a call", () => {
  it("returns short passages, from this reader's book and up to the talk's chapter", async () => {
    const response = await look();
    expect((await response.json()).passages).toBe("He slept under a tree.\n\nThe tree was old.");
    expect(JSON.stringify(h.filters)).toContain("asha");
    expect(h.rpc).toEqual([
      ["claim_book_lookup", { talk: TALK }],
      ["find_passages", { book: "fables", words: expect.arrayContaining(["sleeping"]), last_chapter: 1, max_results: 3 }],
    ]);
  });
  it.each([null, "Bearer wrong", "the-secret", "Bearer "])("refuses %s as the secret, before touching the database", async (authorization) => {
    expect((await look(undefined, authorization)).status).toBe(401);
    expect(h.rpc).toEqual([]);
  });
  it("refuses everyone when no secret is set", async () => {
    vi.stubEnv("SARVAM_TOOL_SECRET", "");
    expect((await look(undefined, "Bearer ")).status).toBe(401);
    expect((await look()).status).toBe(401);
  });
  it("ignores a book, reader or chapter in the request", async () => {
    await look({ talk: TALK, words: "tree", book: "other", chapter: 9, reader: "bala" });
    expect(h.rpc[1][1]).toMatchObject({ book: "fables", last_chapter: 1 });
  });
  it("finds nothing once the call is over or has looked too often", async () => {
    h.claim = [];
    const answer = await (await look()).json();
    expect(answer.passages).toBe("");
    expect(answer.note).toContain("can't look");
    expect(h.rpc).toHaveLength(1);
  });
  it("finds nothing in a book that has left the library, or past the reader's chapter", async () => {
    h.entry = null;
    expect((await (await look()).json()).passages).toBe("");
    h.entry = { furthest_chapter: 0, books: { title: "Fables", author: "", genre: "children", chapter_count: 3 } };
    expect((await (await look()).json()).passages).toBe("");
    expect(h.rpc.some(([name]) => name === "find_passages")).toBe(false);
  });
  it("says so when the book doesn't cover it, and refuses nonsense", async () => {
    h.found = [];
    expect((await (await look()).json()).note).toContain("doesn't seem to say");
    expect((await look({ talk: "x", words: "tree" })).status).toBe(400);
    expect((await look({ talk: TALK, words: "" })).status).toBe(400);
  });
  it("cuts a long passage between sentences", () => {
    const text = `${"The tree stood by the road. ".repeat(30)}`;
    expect(shortPassage(text).length).toBeLessThanOrEqual(500);
    expect(shortPassage(text)).toMatch(/road\.$/);
    expect(shortPassage("word ".repeat(200))).toMatch(/word…$/);
  });
});
