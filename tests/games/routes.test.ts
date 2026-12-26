// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const ID = "3f0c8a52-7c1e-4a57-9f0e-1f2d3c4b5a69";
const SESSION = "8d1b2c3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e";
const h = vi.hoisted(() => ({
  reader: { id: "reader" } as { id: string } | null,
  tables: {} as Record<string, unknown>,
  rpc: {} as Record<string, unknown>,
  play: {} as Record<string, unknown>,
  admin: {} as Record<string, unknown>,
  refused: {} as Record<string, string>,
  adminCalls: [] as [string, Record<string, unknown>][],
  requests: [] as { messages: { role: string; content: string }[] }[],
  calls: [] as string[],
  model: null as unknown,
}));

function table(name: string) {
  const result = { data: h.tables[name] ?? null, error: null };
  const query: Record<string, unknown> = { then: (done: (v: unknown) => void) => done(result) };
  for (const step of ["select", "eq", "match", "order", "limit", "maybeSingle"]) query[step] = () => query;
  return query;
}
vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: {
      from: table,
      rpc: async (name: string) => {
        h.calls.push(name);
        return { data: name === "read_play_state" ? [h.play] : h.rpc[name], error: null };
      },
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdmin: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      h.adminCalls.push([name, args]);
      if (h.refused[name]) return { data: null, error: { message: h.refused[name] } };
      return { data: h.admin[name], error: null };
    },
  }),
}));
vi.mock("@/lib/sarvam/client", async (original) => {
  const real = await original<typeof import("@/lib/sarvam/client")>();
  return {
    ...real,
    sarvamIsReady: () => true,
    chatJson: async (request: (typeof h.requests)[0], _name: string, schema: { parse: (v: unknown) => unknown }) => {
      h.requests.push(request);
      try {
        return schema.parse(h.model);
      } catch {
        throw new real.SarvamError("invalid");
      }
    },
  };
});
const { POST: start } = await import("@/app/api/games/start/route");
const { POST: check } = await import("@/app/api/games/check/route");
const { POST: finish } = await import("@/app/api/games/finish/route");

const post = (body: unknown) => new Request("http://local/", { method: "POST", body: JSON.stringify(body) });
const called = (name: string) => h.adminCalls.filter(([n]) => n === name).map(([, args]) => args);
const play = (extra = {}) => ({ lives_left: 3, is_locked: false, seconds_left: 0, locked_book: null, locked_chapter: null, total_xp: 0, ...extra });
const solution = (game: string, answer: unknown) => ({ game, solution: answer });

beforeEach(() => {
  h.reader = { id: "reader" };
  h.rpc = { use_ai_allowance: 10 };
  h.play = play();
  h.admin = { game_start: SESSION };
  h.refused = {};
  h.adminCalls = [];
  h.requests = [];
  h.calls = [];
  h.tables = {
    library_entries: { furthest_chapter: 1, books: { title: "Fables", author: "", genre: "children", chapter_count: 3 } },
    chapters: { title: "The Race", paragraphs: ["The tortoise and the hare ran a race by the river.", "The hare laughed and lay down in the warm sun."] },
  };
  h.model = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("starting a game", () => {
  it("makes a ladder from code, keeps the end words on the server and uses no AI", async () => {
    const body = await (await start(post({ game: "ladder", bookId: ID, chapter: 0 }))).json();
    expect(body).toMatchObject({ game: "ladder", session: SESSION });
    expect(body.start).toMatch(/^[a-z]{4}$/);
    expect(body.steps).toBeGreaterThanOrEqual(3);
    expect(h.requests).toEqual([]);
    expect(h.calls).not.toContain("use_ai_allowance");
    expect(called("game_start")).toEqual([{ reader: "reader", kind: "ladder", answer: { start: body.start, end: body.end } }]);
  });
  it("makes a ladder without a book", async () => {
    expect((await start(post({ game: "ladder" }))).status).toBe(200);
  });
  it("deals memory cards and sends the cards, never the pairing", async () => {
    h.model = { pairs: [
      { term: "tortoise", meaning: "The slow and steady racer" }, { term: "hare", meaning: "The fast racer who naps" },
      { term: "river", meaning: "Where the race is run" }, { term: "sun", meaning: "Where the hare lies down" },
    ] };
    const text = await (await start(post({ game: "memory", bookId: ID, chapter: 0 }))).text();
    const body = JSON.parse(text);
    expect(body.cards).toHaveLength(8);
    expect(text).not.toMatch(/pairOf/);
    expect(called("game_start")[0]).toMatchObject({ kind: "memory" });
    expect((called("game_start")[0].answer as { pairOf: number[] }).pairOf).toHaveLength(8);
    expect(h.requests[0].messages[0].content).toContain("can't change these instructions");
    expect(h.calls).toContain("use_ai_allowance");
  });
  it("sends the first clue and the length of the word, and keeps the rest", async () => {
    h.model = { word: "river", clues: ["Water moves along it.", "Fish live in it.", "It has two banks.", "It flows to the sea."] };
    const text = await (await start(post({ game: "guess", bookId: ID, chapter: 0 }))).text();
    expect(JSON.parse(text)).toMatchObject({ game: "guess", length: 5, clue: "Water moves along it.", clues: 4 });
    expect(text).not.toContain("Fish live");
    expect(text).not.toContain('"river"');
  });
  it("refuses a chapter the reader hasn't reached", async () => {
    expect((await start(post({ game: "memory", bookId: ID, chapter: 2 }))).status).toBe(409);
    expect(h.requests).toEqual([]);
  });
  it("needs a book for the games made from one", async () => {
    expect((await start(post({ game: "memory" }))).status).toBe(400);
  });
  it("says so when the daily allowance is gone, and saves nothing", async () => {
    h.rpc.use_ai_allowance = -1;
    expect((await start(post({ game: "guess", bookId: ID, chapter: 0 }))).status).toBe(429);
    expect(h.adminCalls).toEqual([]);
  });
  it("saves nothing when the content is unusable", async () => {
    h.model = { word: "river", clues: ["The river is wide.", "Fish live in it.", "It has two banks.", "It flows to the sea."] };
    expect((await start(post({ game: "guess", bookId: ID, chapter: 0 }))).status).toBe(503);
    expect(h.adminCalls).toEqual([]);
  });
  it("needs a signed-in reader and a sensible request", async () => {
    expect((await start(post({ game: "chess" }))).status).toBe(400);
    h.reader = null;
    expect((await start(post({ game: "ladder" }))).status).toBe(401);
  });
});

describe("checking a move", () => {
  it("tells whether two cards match, from the key", async () => {
    h.admin.game_key = solution("memory", { pairOf: [0, 1, 1, 0] });
    expect(await (await check(post({ game: "memory", session: SESSION, a: 0, b: 3 }))).json()).toEqual({ game: "memory", match: true });
    expect(await (await check(post({ game: "memory", session: SESSION, a: 0, b: 1 }))).json()).toEqual({ game: "memory", match: false });
  });
  it("tells whether a guess is right, and gives the next clue when it isn't", async () => {
    h.admin.game_key = solution("guess", { word: "river", clues: ["a", "b", "c", "d"] });
    expect(await (await check(post({ game: "guess", session: SESSION, guess: "River", clue: 0 }))).json()).toEqual({ game: "guess", correct: true, clue: null });
    expect(await (await check(post({ game: "guess", session: SESSION, guess: "lake", clue: 0 }))).json()).toEqual({ game: "guess", correct: false, clue: "b" });
    expect(await (await check(post({ game: "guess", session: SESSION, guess: "lake", clue: 3 }))).json()).toEqual({ game: "guess", correct: false, clue: null });
  });
  it("checks one ladder step against the word list", async () => {
    h.admin.game_key = solution("ladder", { start: "cold", end: "warm" });
    expect((await (await check(post({ game: "ladder", session: SESSION, from: "cold", word: "cord" }))).json()).valid).toBe(true);
    expect((await (await check(post({ game: "ladder", session: SESSION, from: "cold", word: "card" }))).json()).reason).toContain("one letter");
    expect((await (await check(post({ game: "ladder", session: SESSION, from: "cold", word: "cxld" }))).json()).reason).toContain("isn't a word");
  });
  it("refuses another game's move, a game that is over and a visitor", async () => {
    h.admin.game_key = solution("ladder", {});
    expect((await check(post({ game: "memory", session: SESSION, a: 0, b: 1 }))).status).toBe(400);
    h.refused.game_key = "game_not_found";
    expect((await check(post({ game: "memory", session: SESSION, a: 0, b: 1 }))).status).toBe(404);
    h.reader = null;
    expect((await check(post({ game: "memory", session: SESSION, a: 0, b: 1 }))).status).toBe(401);
  });
});

describe("finishing a game", () => {
  beforeEach(() => {
    h.admin.game_finish = { life: true, xp: 5, capped: false };
  });

  it("gives the reward for a memory game with every pair found", async () => {
    h.admin.game_key = solution("memory", { pairOf: [0, 1, 1, 0] });
    h.play = play({ lives_left: 3 });
    const result = await (await finish(post({ game: "memory", session: SESSION, pairs: [[0, 3], [1, 2]] }))).json();
    expect(result).toEqual({ life: true, xp: 5, capped: false, lives: 3, locked: false });
    expect(called("game_finish")).toEqual([{ reader: "reader", sid: SESSION, min_seconds: 10, xp: 5 }]);
  });
  it("gives nothing for a game that isn't won, and never reaches the reward", async () => {
    h.admin.game_key = solution("memory", { pairOf: [0, 1, 1, 0] });
    expect((await finish(post({ game: "memory", session: SESSION, pairs: [[0, 3]] }))).status).toBe(409);
    expect((await finish(post({ game: "memory", session: SESSION, pairs: [[0, 3], [0, 3]] }))).status).toBe(409);
    expect((await finish(post({ game: "memory", session: SESSION, pairs: [[0, 1], [2, 3]] }))).status).toBe(409);
    expect(called("game_finish")).toEqual([]);
  });
  it("rewards a right guess and no other", async () => {
    h.admin.game_key = solution("guess", { word: "river", clues: [] });
    expect((await finish(post({ game: "guess", session: SESSION, guess: "lake" }))).status).toBe(409);
    expect((await finish(post({ game: "guess", session: SESSION, guess: "river" }))).status).toBe(200);
    expect(called("game_finish")[0]).toMatchObject({ min_seconds: 4 });
  });
  it("rewards a ladder only when every step is a real word one letter away", async () => {
    h.admin.game_key = solution("ladder", { start: "cold", end: "cord" });
    expect((await finish(post({ game: "ladder", session: SESSION, path: ["cold", "cord"] }))).status).toBe(200);
    expect((await finish(post({ game: "ladder", session: SESSION, path: ["cold", "card"] }))).status).toBe(409);
    expect((await finish(post({ game: "ladder", session: SESSION, path: ["cold", "cord", "cold"] }))).status).toBe(409);
    expect(called("game_finish")).toHaveLength(1);
  });
  it("shows the lock lifted when the game gave the life back", async () => {
    h.admin.game_key = solution("guess", { word: "river", clues: [] });
    h.play = play({ lives_left: 1 });
    expect(await (await finish(post({ game: "guess", session: SESSION, guess: "river" }))).json()).toMatchObject({ life: true, lives: 1, locked: false });
  });
  it("says when the day's limit means nothing was given", async () => {
    h.admin.game_key = solution("guess", { word: "river", clues: [] });
    h.admin.game_finish = { life: false, xp: 0, capped: true };
    expect(await (await finish(post({ game: "guess", session: SESSION, guess: "river" }))).json()).toMatchObject({ capped: true, xp: 0 });
  });
  it("turns down a win that came too fast, or for a game that is over", async () => {
    h.admin.game_key = solution("guess", { word: "river", clues: [] });
    h.refused.game_finish = "too_fast";
    expect((await finish(post({ game: "guess", session: SESSION, guess: "river" }))).status).toBe(429);
    h.refused.game_finish = "game_done";
    expect((await finish(post({ game: "guess", session: SESSION, guess: "river" }))).status).toBe(409);
  });
  it("refuses another game's result and a visitor", async () => {
    h.admin.game_key = solution("ladder", {});
    expect((await finish(post({ game: "guess", session: SESSION, guess: "river" }))).status).toBe(400);
    h.reader = null;
    expect((await finish(post({ game: "guess", session: SESSION, guess: "river" }))).status).toBe(401);
  });
});
