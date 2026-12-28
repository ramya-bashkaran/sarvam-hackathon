import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => ({ upsert: async (row: Record<string, unknown>) => { saved.push(row); return { data: null, error: null }; } }) }) }));
import { countTalk, rateTalk } from "@/lib/talk/rate";
import type { TalkLine } from "@/lib/talk/types";

const lines: TalkLine[] = [
  { position: 0, role: "bee", content: "Hi! Why did the wall go up?" },
  { position: 1, role: "reader", content: "He wanted the garden for himself, and I do the same with my desk." },
  { position: 2, role: "bee", content: "Really? What would happen if you shared it?" },
];
const client = (left: boolean) => ({ rpc: async () => ({ data: left, error: null }) }) as never;
const talk = { id: "t1", voice: true, language: "ta" as const, lines, paragraphs: ["The Giant built a wall."] };
const fetchMock = vi.fn();
beforeEach(() => {
  process.env.SARVAM_API_KEY = "key";
  saved.length = 0;
  fetchMock.mockReset().mockImplementation(async (_: string, init: RequestInit) => {
    const { questions } = JSON.parse(init.body as string);
    return Response.json({ answers: Object.fromEntries(Object.keys(questions).map((k) => [k, { type: "noul", noul: k === "natural" ? 0.214 : 0.9 }])) });
  });
  vi.stubGlobal("fetch", fetchMock);
});

describe("Rating a talk", () => {
  it("counts words, double questions and who talked most", () => {
    expect(countTalk(lines)).toEqual({ bee_words: 8, two_questions: 1, reader_share: 48 });
    expect(countTalk([])).toEqual({ bee_words: 0, two_questions: 0, reader_share: 0 });
  });
  it("saves numbers, and nothing that was said", async () => {
    await rateTalk(client(true), talk);
    expect(saved).toEqual([{ talk_id: "t1", voice: true, language: "ta", bee_words: 8, two_questions: 1, reader_share: 48, scores: { listens: 90, own_life: 90, true_to_book: 90, natural: 21 } }]);
    expect(JSON.stringify(saved)).not.toMatch(/desk|garden|wall/i);
  });
  it("asks about Tamil only in Tamil talks", async () => {
    await rateTalk(client(true), { ...talk, language: "en" });
    expect(saved[0].scores).not.toHaveProperty("natural");
  });
  it("still keeps the counts when Prism can't answer or today's limit is used", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockImplementation(async () => new Response("{}", { status: 400 }));
    await rateTalk(client(true), talk);
    await rateTalk(client(false), talk);
    expect(saved.map((s) => s.scores)).toEqual([{}, {}]);
  });
});
