// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  reader: { id: "reader-1", isGuest: false, email: "a@example.com" } as { id: string; isGuest: boolean; email: string } | null,
  limit: { data: true as unknown, error: null as { message: string } | null },
  limitCalls: [] as string[],
  message: null as null | { id: number; body: string; user_id: string },
  verdict: { isToxic: false, isSpoiler: false, toxicProb: 0, spoilerProb: 0, intent: "discussion", flagged: false },
  moderated: 0,
  updates: [] as { values: unknown; id: number }[],
  chatJson: vi.fn(),
  translate: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: {
      rpc: async (name: string, args: { what: string }) => {
        h.limitCalls.push(`${name}:${args.what}`);
        return h.limit;
      },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.message }) }) }) }),
    },
  }),
  requireReader: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({ update: (values: unknown) => ({ eq: async (_: string, id: number) => (h.updates.push({ values, id }), { error: null }) }) }),
  }),
}));
vi.mock("@/lib/community/ai/moderate", () => ({
  moderateMessage: async () => (h.moderated++, h.verdict),
}));
vi.mock("@/lib/sarvam/client", () => ({ chatJson: h.chatJson, call: vi.fn() }));
vi.mock("@/lib/sarvam/translate", () => ({ translateAll: h.translate }));
vi.mock("@/lib/sarvam/listen", () => ({ transcribe: async () => "hello" }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { spendCommunityLimit } from "@/lib/community/ai/limits";
import { POST as ai } from "@/app/api/community/chat/ai/route";
import { POST as moderate } from "@/app/api/community/chat/moderate/route";
import { POST as speak } from "@/app/api/community/chat/speak/route";

const json = (body: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  h.reader = { id: "reader-1", isGuest: false, email: "a@example.com" };
  h.limit = { data: true, error: null };
  h.limitCalls = [];
  h.message = { id: 7, body: "You are awful", user_id: "reader-1" };
  h.verdict = { isToxic: false, isSpoiler: false, toxicProb: 0, spoilerProb: 0, intent: "discussion", flagged: false };
  h.moderated = 0;
  h.updates = [];
  h.chatJson.mockReset();
  h.translate.mockReset();
});

describe("community AI limit", () => {
  const client = { rpc: async () => h.limit } as never;

  it("passes while the reader has uses left", async () => {
    expect(await spendCommunityLimit(client, "community_ai_helper")).toBe(true);
  });

  it("refuses when the daily limit is used up", async () => {
    h.limit = { data: false, error: null };
    expect(await spendCommunityLimit(client, "community_ai_helper")).toBe(false);
  });

  it("refuses when the check itself fails, so Sarvam is never called for free", async () => {
    h.limit = { data: null, error: { message: "boom" } };
    expect(await spendCommunityLimit(client, "community_ai_helper")).toBe(false);
  });
});

describe("community chat AI route", () => {
  it("turns guests away before spending anything", async () => {
    h.reader = { id: "g", isGuest: true, email: "" };
    expect((await ai(json({ action: "translate", text: "hi" }))).status).toBe(403);
    expect(h.limitCalls).toEqual([]);
  });

  it("rejects an unknown action or oversized text before spending anything", async () => {
    expect((await ai(json({ action: "write_essay" }))).status).toBe(400);
    expect((await ai(json({ action: "translate", text: "x".repeat(2001) }))).status).toBe(400);
    expect(h.limitCalls).toEqual([]);
  });

  it("answers 429 when the reader's limit is used up, without calling Sarvam", async () => {
    h.limit = { data: false, error: null };
    const res = await ai(json({ action: "translate", text: "hello" }));
    expect(res.status).toBe(429);
    expect(h.translate).not.toHaveBeenCalled();
  });

  it("counts one use per request, and translates", async () => {
    h.translate.mockResolvedValue("வணக்கம்");
    const res = await ai(json({ action: "translate", text: "hello", targetLang: "ta" }));
    expect(await res.json()).toEqual({ translated: "வணக்கம்" });
    expect(h.limitCalls).toEqual(["claim_community_ai:community_ai_helper"]);
    expect(h.translate).toHaveBeenCalledWith("hello", "ta-IN");
  });

  it("never sends Sarvam's error text to the browser", async () => {
    h.translate.mockRejectedValue(new Error("secret upstream detail"));
    const res = await ai(json({ action: "translate", text: "hello" }));
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("secret");
  });
});

describe("community speech route", () => {
  const audio = (size: number) => {
    const form = new FormData();
    form.set("audio", new Blob([new Uint8Array(size)]));
    return new Request("http://x", { method: "POST", body: form });
  };

  it("rejects empty and oversized recordings before spending anything", async () => {
    expect((await speak(audio(0))).status).toBe(400);
    expect((await speak(audio(2_000_001))).status).toBe(400);
    expect(h.limitCalls).toEqual([]);
  });

  it("stops at the daily limit", async () => {
    h.limit = { data: false, error: null };
    expect((await speak(audio(100))).status).toBe(429);
  });

  it("transcribes within the limit", async () => {
    expect(await (await speak(audio(100))).json()).toEqual({ text: "hello" });
  });
});

describe("community moderation route", () => {
  it("only looks at the reader's own messages", async () => {
    h.message = { id: 7, body: "x", user_id: "someone-else" };
    expect((await moderate(json({ messageId: 7 }))).status).toBe(404);
    h.message = null;
    expect((await moderate(json({ messageId: 7 }))).status).toBe(404);
    expect(h.moderated).toBe(0);
  });

  it("skips quietly when the limit is used up, so chat keeps working", async () => {
    h.limit = { data: false, error: null };
    expect(await (await moderate(json({ messageId: 7 }))).json()).toEqual({ flagged: false, skipped: true });
    expect(h.moderated).toBe(0);
  });

  it("changes nothing for a fine message", async () => {
    await moderate(json({ messageId: 7 }));
    expect(h.updates).toEqual([]);
  });

  it("hides a toxic message and covers a spoiler", async () => {
    h.verdict = { ...h.verdict, isToxic: true, isSpoiler: true, flagged: true };
    const res = await moderate(json({ messageId: 7 }));
    expect(await res.json()).toMatchObject({ flagged: true, toxic: true, spoiler: true });
    expect(h.updates).toEqual([{ values: { is_toxic: true, is_spoiler: true }, id: 7 }]);
  });

  it("rejects a bad request", async () => {
    expect((await moderate(json({ messageId: "7; drop table" }))).status).toBe(400);
  });
});
