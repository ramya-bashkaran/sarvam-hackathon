// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  reader: { id: "reader-1", isGuest: false, email: "a@example.com" } as { id: string; isGuest: boolean; email: string } | null,
  rpc: vi.fn(),
  owner: null as string | null,
}));

vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({ reader: h.reader, supabase: {
    rpc: h.rpc,
    from: (table: string) => {
      const data = { library_entries: { furthest_chapter: 1, books: { title: "T", author: "A", genre: "general", chapter_count: 3 } }, chapters: { title: "One", paragraphs: ["word ".repeat(200)] }, books: { owner_id: h.owner } }[table];
      const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data, error: null }) };
      return query;
    },
  } }),
  requireReader: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: vi.fn() }) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { GET, POST } from "@/app/api/community/compete/route";
import {
  battlePoints, cleanScoring, competitionMessage, createCompetition, defaultScoring, eventPoints, rankEntries, rewardFor, scoringWorks,
} from "@/lib/community/scoring";

const post = (body: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
const soon = () => new Date(Date.now() + 3 * 86_400_000).toISOString();

describe("scoring", () => {
  it("is deterministic and mirrors the database", () => {
    const s = { battle: 100, speed: 50 };
    expect(battlePoints(s, true, 0)).toBe(150);
    expect(battlePoints(s, true, 10_000)).toBe(125);
    expect(battlePoints(s, true, 25_000)).toBe(100);
    expect(battlePoints(s, true, 30_001)).toBe(0);
    expect(battlePoints(s, false, 0)).toBe(0);
    expect(battlePoints(s, true, 10_000)).toBe(battlePoints(s, true, 10_000));
    expect(eventPoints(defaultScoring("individual"), "quiz")).toBe(20);
    expect(eventPoints(defaultScoring("marathon"), "quiz")).toBe(0);
  });

  it("keeps only the points that fit the type", () => {
    expect(cleanScoring("mystery_tournament", { mystery: 40, chapter: 99 })).toEqual({ mystery: 40 });
    expect(cleanScoring("marathon", { chapter: 500 })).toEqual({});
    expect(cleanScoring("marathon", { chapter: 1.5 })).toEqual({});
    expect(scoringWorks({ chapter: 0 })).toBe(false);
    expect(scoringWorks({ battle: 0, speed: 50 })).toBe(false);
    expect(scoringWorks({ chapter: 1 })).toBe(true);
  });

  it("ranks ties together and skips the next place", () => {
    const ranked = rankEntries([
      { id: "c", points: 20, lastAt: "2026-01-01T00:00:00Z" },
      { id: "a", points: 50, lastAt: "2026-01-02T00:00:00Z" },
      { id: "b", points: 50, lastAt: "2026-01-01T00:00:00Z" },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([["b", 1], ["a", 1], ["c", 3]]);
  });

  it("pays nothing to a field of one or to a zero score", () => {
    expect(rewardFor(1, 50, 1)).toEqual({ xp: 0, points: 0 });
    expect(rewardFor(1, 0, 5)).toEqual({ xp: 0, points: 0 });
    expect(rewardFor(1, 10, 2)).toEqual({ xp: 150, points: 75 });
    expect(rewardFor(3, 10, 5)).toEqual({ xp: 80, points: 40 });
    expect(rewardFor(4, 10, 5)).toEqual({ xp: 20, points: 10 });
  });

  it("explains errors kindly and never shows raw text", () => {
    expect(competitionMessage({ message: "bad_dates" })).toMatch(/dates/);
    expect(competitionMessage({ message: "relation \"x\" does not exist" })).toBe("Something went wrong. Try again.");
  });

  it("checks the create request", () => {
    expect(createCompetition.safeParse({ title: "ab", type: "individual", endsAt: soon() }).success).toBe(false);
    expect(createCompetition.safeParse({ title: "Cup", type: "hack", endsAt: soon() }).success).toBe(false);
    expect(createCompetition.safeParse({ title: "Cup", type: "individual", endsAt: soon(), scoring: { chapter: 500 } }).success).toBe(false);
    expect(createCompetition.safeParse({ title: "Cup", type: "individual", endsAt: soon() }).success).toBe(true);
  });
});

describe("competition routes", () => {
  beforeEach(() => {
    h.reader = { id: "reader-1", isGuest: false, email: "a@example.com" };
    h.rpc.mockReset();
  });

  it("keeps guests out", async () => {
    h.reader = { id: "g", isGuest: true, email: "" };
    expect((await GET(new Request("http://x?scope=browse"))).status).toBe(403);
    expect((await POST(post({ title: "Cup", type: "individual", endsAt: soon() }))).status).toBe(403);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("rejects an unknown scope and a bad body", async () => {
    expect((await GET(new Request("http://x?scope=everything"))).status).toBe(400);
    expect((await POST(post({ title: "x" }))).status).toBe(400);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("lists competitions for a scope", async () => {
    h.rpc.mockResolvedValue({ data: [{ id: "1" }], error: null });
    const response = await GET(new Request("http://x?scope=mine"));
    expect(await response.json()).toEqual([{ id: "1" }]);
    expect(h.rpc).toHaveBeenCalledWith("competition_list", { p_scope: "mine" });
  });

  it("never sends a score and keeps only the points that fit", async () => {
    h.rpc.mockResolvedValue({ data: "new-id", error: null });
    const response = await POST(post({ title: "Cup", type: "marathon", endsAt: soon(), scoring: { chapter: 12, quiz: 99 }, points: 9999 }));
    expect(await response.json()).toEqual({ id: "new-id" });
    const args = h.rpc.mock.calls[0][1];
    expect(args.p_scoring).toEqual({ chapter: 12 });
    expect(JSON.stringify(args)).not.toContain("9999");
  });

  it("turns database errors into a kind message", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "too_many_competitions" } });
    const response = await POST(post({ title: "Cup", type: "individual", endsAt: soon() }));
    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toMatch(/five competitions/);
  });

  it("asks for a book and chapter for a quiz battle", async () => {
    const response = await POST(post({ title: "Duel", type: "quiz_battle", endsAt: soon() }));
    expect(response.status).toBe(400);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("keeps an uploaded book out of a battle everyone can join, before paying for questions", async () => {
    h.owner = "reader-1";
    const response = await POST(post({ title: "Duel", type: "quiz_battle", endsAt: soon(), visibility: "public", bookId: "10000000-0000-4000-8000-000000000001", chapter: 0 }));
    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).toContain("has to be private");
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
