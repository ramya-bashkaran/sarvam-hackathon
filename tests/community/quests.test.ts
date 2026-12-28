// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  reader: { id: "reader-1", isGuest: false, email: "a@example.com" } as { id: string; isGuest: boolean; email: string } | null,
  board: { data: { today: "2026-12-28", quests: [], history: [], totals: { xp: 0, points: 0, level: 1 } } as unknown, error: null as { message: string } | null },
  calls: [] as string[],
}));

vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: { rpc: async (name: string) => (h.calls.push(name), h.board) },
  }),
  requireReader: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { GET } from "@/app/api/community/quests/route";
import { daysLeft, newlyFinished, type Quest } from "@/lib/community/quests";

const quest = (id: string, completedAt: string | null, claimedAt: string | null = null): Quest => ({
  id, templateId: "t", scope: "daily", audience: "individual", title: "Q", description: "", eventType: "chapter_completed",
  goal: 1, progress: completedAt ? 1 : 0, memberCap: null, startsOn: "2026-12-28", endsOn: "2026-12-28", completedAt,
  groupId: null, groupName: null, myContribution: 0, claimedAt, xpGranted: null, pointsGranted: null,
  reward: { xp: 20, points: 10, badge: null, costume: null, costumeId: null }, contributors: [],
});

beforeEach(() => {
  h.reader = { id: "reader-1", isGuest: false, email: "a@example.com" };
  h.board = { data: { today: "2026-12-28", quests: [], history: [], totals: { xp: 0, points: 0, level: 1 } }, error: null };
  h.calls = [];
});

describe("quest board route", () => {
  it("turns guests away before asking the database", async () => {
    h.reader = { id: "g", isGuest: true, email: "" };
    expect((await GET()).status).toBe(403);
    expect(h.calls).toEqual([]);
  });

  it("returns the board", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ today: "2026-12-28", totals: { level: 1 } });
    expect(h.calls).toEqual(["quest_board"]);
  });

  it("never sends the database's error text to the browser", async () => {
    h.board = { data: null, error: { message: "secret detail" } };
    const res = await GET();
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("secret");
  });
});

describe("quest helpers", () => {
  it("finds quests that finished since the last look", () => {
    const before = [quest("a", null), quest("b", null), quest("c", "2026-12-28T01:00:00Z")];
    const after = [quest("a", "2026-12-28T02:00:00Z"), quest("b", null), quest("c", "2026-12-28T01:00:00Z")];
    expect(newlyFinished(before, after).map((q) => q.id)).toEqual(["a"]);
  });

  it("does not celebrate a quest that is new on the page and already finished", () => {
    expect(newlyFinished([], [quest("a", "2026-12-28T02:00:00Z")])).toEqual([]);
  });

  it("counts the days left, including today", () => {
    expect(daysLeft("2026-12-28", "2026-12-28")).toBe(1);
    expect(daysLeft("2027-01-03", "2026-12-28")).toBe(7);
    expect(daysLeft("2026-12-27", "2026-12-28")).toBe(0);
  });
});
