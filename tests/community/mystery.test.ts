// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  reader: { id: "reader-1", isGuest: false, email: "a@example.com" } as { id: string; isGuest: boolean; email: string } | null,
  answer: { data: null as unknown, error: null as { code?: string; message: string } | null },
  waiting: { data: null as unknown, error: null as { message: string } | null },
  context: { data: { question: "Who?", expected: "The Fox" } as unknown, error: null as { message: string } | null },
  limit: true,
  ready: true,
  same: vi.fn(),
  came: vi.fn(),
  admin: [] as { name: string; args: Record<string, unknown> }[],
}));

vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: {
      rpc: async (name: string) => (name === "mystery_waiting" ? h.waiting : name === "claim_community_ai" ? { data: h.limit, error: null } : h.answer),
      from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { paragraphs: ["The fox came home."] }, error: null }) }) }) }) }),
    },
  }),
  requireReader: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      h.admin.push({ name, args });
      return name === "mystery_judge_context" ? h.context : { data: { status: "solved", from: name }, error: null };
    },
  }),
}));
vi.mock("@/lib/community/ai/judge", () => ({ sameAnswer: h.same, predictionCameTrue: h.came }));
vi.mock("@/lib/sarvam/client", async (original) => ({ ...(await original<typeof import("@/lib/sarvam/client")>()), sarvamIsReady: () => h.ready }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { POST as answer } from "@/app/api/community/mystery/answer/route";
import { POST as resolve } from "@/app/api/community/mystery/resolve/route";
import { GET as history } from "@/app/api/community/mystery/history/route";
import { buildOrdering, buildWord, sentencesOf } from "@/lib/community/mystery/build";
import { checkMystery, cosine, parseVector, wordOverlap, type RawMystery } from "@/lib/community/mystery/check";
import { pickDifficulty, pickType, secondsLeft, type MysteryType } from "@/lib/community/mystery/types";

const ID = "5f1b1d4e-9f0a-4c35-8d57-0d1d3a6b8a11";
const json = (body: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

/** A seeded random, so a test always sees the same choices. */
const seeded = (seed = 7) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

const CHAPTER = [
  "The old gardener walked slowly through the morning mist toward the garden gate.",
  "Beyond the hedge a silver fox watched him carefully from the shadows of the orchard.",
  "He carried a heavy lantern because the lane behind the cottage was always dark.",
  "Marta waited inside and counted the minutes until her grandfather would return home.",
  "When the bell rang from the village tower, everyone in the valley stopped to listen.",
  "A letter arrived that afternoon with strange markings pressed into the wax seal.",
  "Nobody in the household recognised the handwriting, and nobody dared to open it.",
  "At last Marta broke the seal and read the message aloud to the silent kitchen.",
];
const TEXT = CHAPTER.join("\n");

describe("code-built challenges", () => {
  it("builds a word puzzle from a real word in the chapter, with a gap and exactly the right letters", () => {
    const built = buildWord(CHAPTER, "medium", seeded())!;
    expect(built).not.toBeNull();
    const word = built.answer;
    expect(TEXT.toLowerCase()).toContain(word);
    expect(built.payload.clue).toContain("____");
    expect(built.payload.clue!.toLowerCase()).not.toContain(word);
    // The tiles hold every letter of the word, with the extra ones on top.
    const remaining = [...built.payload.tiles!];
    for (const letter of [...word]) expect(remaining.splice(remaining.indexOf(letter), 1)).toEqual([letter]);
    expect(remaining).toHaveLength(2);
    expect(built.payload.tiles!.join("")).not.toBe(word);
    expect(built.hints).toHaveLength(2);
    expect(built.hints[0]).toContain(word[0]);
  });

  it("makes harder puzzles with more spare letters", () => {
    const hard = buildWord(CHAPTER, "hard", seeded())!;
    expect(hard.payload.tiles!.length - [...hard.answer].length).toBe(4);
    expect(buildWord(CHAPTER, "easy", seeded())!.payload.tiles!.length).toBe([...buildWord(CHAPTER, "easy", seeded())!.answer].length);
  });

  it("builds nothing from a chapter with no usable sentence", () => {
    expect(buildWord(["Short.", "Too small."], "easy")).toBeNull();
  });

  it("builds an ordering whose answer restores the reading order", () => {
    for (const [difficulty, count] of [["easy", 3], ["medium", 4]] as const) {
      const built = buildOrdering(CHAPTER, difficulty, seeded(3))!;
      const items = built.payload.items!;
      expect(items).toHaveLength(count);
      const restored = built.answer.split(",").map((i) => items[Number(i)]);
      const positions = restored.map((s) => sentencesOf(CHAPTER).indexOf(s));
      expect(positions.every((p) => p >= 0)).toBe(true);
      expect([...positions].sort((a, b) => a - b)).toEqual(positions);
      // It was jumbled, not left in order.
      expect(items).not.toEqual(restored);
    }
  });

  it("builds no ordering when the chapter has too few moments", () => {
    expect(buildOrdering(CHAPTER.slice(0, 3), "hard")).toBeNull();
  });
});

const raw = (over: Partial<RawMystery> = {}): RawMystery => ({
  question: "I walk through the orchard at dawn, silver and quiet, and I watch the gardener. Who am I?",
  clues: [],
  answer: "silver fox",
  variants: ["the fox", "Fox"],
  options: [],
  hints: ["It lives near the orchard.", "It is a wild animal with a bushy tail."],
  ...over,
});

describe("checking a written challenge", () => {
  it("accepts a riddle whose answer is in the chapter and never given away", () => {
    const built = checkMystery("riddle", raw(), TEXT)!;
    expect(built.kind).toBe("text");
    expect(built.answer).toBe("silver fox");
    expect(built.hints).toHaveLength(2);
  });

  it("refuses an answer that is not in the chapter", () => {
    expect(checkMystery("riddle", raw({ answer: "purple dragon" }), TEXT)).toBeNull();
  });

  it("refuses a question or hint that gives the answer away", () => {
    expect(checkMystery("riddle", raw({ question: "I am the silver fox of the orchard, and I watch the gardener. Who am I?" }), TEXT)).toBeNull();
    expect(checkMystery("riddle", raw({ hints: ["It is a silver fox.", "It has a tail."] }), TEXT)).toBeNull();
  });

  it("refuses fewer than two hints, or a challenge unrelated to the chapter", () => {
    expect(checkMystery("riddle", raw({ hints: ["Only one."] }), TEXT)).toBeNull();
    expect(checkMystery("riddle", raw({ question: "Which planet has rings of ice and dust around it, long ago?", hints: ["It is far away.", "It is very cold."] }), TEXT)).toBeNull();
  });

  it("builds a character challenge only from four names that are all in the chapter", () => {
    const options = ["Marta", "gardener", "silver fox", "village"];
    const built = checkMystery("character", raw({ answer: "Marta", options, question: "I counted the minutes inside the cottage, waiting for my grandfather. Who am I?", hints: ["I wait inside.", "I read the letter aloud."] }), TEXT, seeded())!;
    expect(built.kind).toBe("choice");
    expect([...built.payload.options!].sort()).toEqual([...options].sort());
    expect(built.answer).toBe("Marta");
    expect(checkMystery("character", raw({ answer: "Marta", options: [...options.slice(0, 3), "Zanzibar"], question: "I counted the minutes inside the cottage, waiting for my grandfather. Who am I?" }), TEXT)).toBeNull();
    expect(checkMystery("character", raw({ answer: "Marta", options: options.slice(0, 3) }), TEXT)).toBeNull();
    expect(checkMystery("character", raw({ answer: "Nobody", options }), TEXT)).toBeNull();
  });

  it("needs exactly three clues for a clue hunt", () => {
    const clues = ["It watches from the shadows.", "It lives in the orchard.", "It has a silver coat."];
    expect(checkMystery("clue", raw({ question: "What is being described?", clues }), TEXT)!.payload.clues).toEqual(clues);
    expect(checkMystery("clue", raw({ question: "What is being described?", clues: clues.slice(0, 2) }), TEXT)).toBeNull();
    expect(checkMystery("clue", raw({ question: "What is being described?", clues: [...clues.slice(0, 2), "It is a silver fox."] }), TEXT)).toBeNull();
  });

  it("keeps a prediction question with no answer or hints", () => {
    const built = checkMystery("prediction", raw({ question: "Marta holds the sealed letter in the silent kitchen. What do you think it says?", answer: "", hints: [] }), TEXT)!;
    expect(built).toMatchObject({ kind: "prediction", answer: "", hints: [], variants: [] });
    expect(checkMystery("prediction", raw({ question: "What happens next in the story?", answer: "", hints: [] }), TEXT)).toBeNull();
  });
});

describe("choosing the day's challenge", () => {
  const all: MysteryType[] = ["character", "clue", "word", "riddle", "ordering", "prediction"];

  it("is the same for the same reader and day, and never repeats yesterday's kind", () => {
    expect(pickType("a:2026-12-28", all, null)).toBe(pickType("a:2026-12-28", all, null));
    for (const yesterday of all) for (let n = 0; n < 20; n++) expect(pickType(`r${n}`, all, yesterday)).not.toBe(yesterday);
  });

  it("uses the only kind there is, even if it was yesterday's", () => {
    expect(pickType("x", ["word"], "word")).toBe("word");
  });

  it("starts new readers gently and gives experienced readers harder ones", () => {
    for (let n = 0; n < 30; n++) {
      expect(pickDifficulty("beginner", `s${n}`)).not.toBe("hard");
      expect(pickDifficulty("experienced", `s${n}`)).not.toBe("easy");
    }
  });

  it("counts down from the server's clock", () => {
    const c = { expiresAt: "2026-12-28T10:10:00Z", serverNow: "2026-12-28T10:00:00Z" };
    expect(secondsLeft(c, 1000, 1000)).toBe(600);
    expect(secondsLeft(c, 1000, 31_000)).toBe(570);
    expect(secondsLeft(c, 1000, 9_000_000)).toBe(0);
  });
});

describe("comparing challenges", () => {
  it("reads vectors and measures how alike they point", () => {
    expect(parseVector("[1, 0.5,-2]")).toEqual([1, 0.5, -2]);
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });

  it("measures shared words when meaning can't be compared", () => {
    expect(wordOverlap("the silver fox watches the gardener", "the silver fox watches the gardener")).toBe(1);
    expect(wordOverlap("silver fox orchard gardener", "village bell valley letter")).toBe(0);
  });
});

describe("answer route", () => {
  beforeEach(() => {
    h.reader = { id: "reader-1", isGuest: false, email: "a@example.com" };
    h.answer = { data: { id: ID, status: "solved", correct: true }, error: null };
    h.context = { data: { question: "Who?", expected: "The Fox" }, error: null };
    h.limit = true;
    h.ready = true;
    h.admin = [];
    h.same.mockReset();
  });

  it("turns away guests and bad requests", async () => {
    h.reader = { id: "g", isGuest: true, email: "" };
    expect((await answer(json({ id: ID, answer: "fox" }))).status).toBe(403);
    h.reader = { id: "reader-1", isGuest: false, email: "" };
    expect((await answer(json({ id: "nope", answer: "fox" }))).status).toBe(400);
    expect((await answer(json({ id: ID, answer: "   " }))).status).toBe(400);
  });

  it("returns an exact answer without asking Sarvam", async () => {
    const response = await answer(json({ id: ID, answer: "fox" }));
    expect(await response.json()).toMatchObject({ status: "solved" });
    expect(h.same).not.toHaveBeenCalled();
    expect(h.admin).toHaveLength(0);
  });

  it("says when a challenge is gone", async () => {
    h.answer = { data: null, error: { code: "P0002", message: "mystery_not_found" } };
    expect((await answer(json({ id: ID, answer: "fox" }))).status).toBe(404);
  });

  it("sends an unmatched text answer to the judge and records its verdict", async () => {
    h.answer = { data: { id: ID, status: "open", judge: true }, error: null };
    h.same.mockResolvedValue(true);
    const response = await answer(json({ id: ID, answer: "a red fox" }));
    expect(h.same).toHaveBeenCalledWith("Who?", "The Fox", "a red fox");
    expect(h.admin.map((c) => c.name)).toEqual(["mystery_judge_context", "mystery_judged"]);
    expect(h.admin[1].args).toMatchObject({ p_user: "reader-1", p_id: ID, p_answer: "a red fox", p_accepted: true });
    expect(await response.json()).toMatchObject({ status: "solved" });
  });

  it("counts a refused answer as wrong, and an exact match is the only way in once the limit is used up", async () => {
    h.answer = { data: { id: ID, status: "open", judge: true }, error: null };
    h.same.mockResolvedValue(true);
    h.limit = false;
    await answer(json({ id: ID, answer: "a red fox" }));
    expect(h.same).not.toHaveBeenCalled();
    expect(h.admin[1].args.p_accepted).toBe(false);
  });

  it("does not judge a challenge that already ended", async () => {
    h.answer = { data: { id: ID, status: "open", judge: true }, error: null };
    h.context = { data: null, error: null };
    const response = await answer(json({ id: ID, answer: "a red fox" }));
    expect(await response.json()).toMatchObject({ judge: false });
    expect(h.admin.map((c) => c.name)).toEqual(["mystery_judge_context"]);
  });

  it("tells the reader when Sarvam can't be reached, without recording a wrong answer", async () => {
    const { SarvamError } = await import("@/lib/sarvam/client");
    h.answer = { data: { id: ID, status: "open", judge: true }, error: null };
    h.same.mockRejectedValue(new SarvamError("busy"));
    const response = await answer(json({ id: ID, answer: "a red fox" }));
    expect(response.status).toBe(503);
    expect(h.admin.map((c) => c.name)).toEqual(["mystery_judge_context"]);
  });
});

describe("resolve route", () => {
  beforeEach(() => {
    h.reader = { id: "reader-1", isGuest: false, email: "a@example.com" };
    h.waiting = { data: { question: "What next?", prediction: "A fox", bookId: "b", nextChapter: 2 }, error: null };
    h.limit = true;
    h.ready = true;
    h.admin = [];
    h.came.mockReset();
  });

  it("waits until the next chapter has been read", async () => {
    h.waiting = { data: null, error: null };
    expect((await resolve(json({ id: ID }))).status).toBe(409);
    expect(h.came).not.toHaveBeenCalled();
  });

  it("judges against the next chapter and settles on the verdict", async () => {
    h.came.mockResolvedValue(true);
    const response = await resolve(json({ id: ID }));
    expect(h.came).toHaveBeenCalledWith("What next?", "A fox", "The fox came home.");
    expect(h.admin).toEqual([{ name: "mystery_settle", args: { p_user: "reader-1", p_id: ID, p_accepted: true } }]);
    expect(response.status).toBe(200);
  });

  it("leaves the prediction waiting when the day's allowance is used up", async () => {
    h.limit = false;
    expect((await resolve(json({ id: ID }))).status).toBe(429);
    expect(h.admin).toHaveLength(0);
  });

  it("needs a working Sarvam key", async () => {
    h.ready = false;
    expect((await resolve(json({ id: ID }))).status).toBe(503);
  });
});

describe("history route", () => {
  it("refuses a cursor that is not a date", async () => {
    h.reader = { id: "reader-1", isGuest: false, email: "a@example.com" };
    expect((await history(new Request("http://x/api?before=soon"))).status).toBe(400);
  });
});
