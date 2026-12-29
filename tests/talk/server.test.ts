// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const ID = "3f0c8a52-7c1e-4a57-9f0e-1f2d3c4b5a69";
const h = vi.hoisted(() => ({
  reader: { id: "reader" } as { id: string } | null,
  tables: {} as Record<string, unknown>,
  rpc: {} as Record<string, unknown>,
  saved: [] as [string, unknown][],
  calls: [] as string[],
  requests: [] as { model: string; messages: { role: string; content: string }[] }[],
  guide: null as unknown,
  card: null as unknown,
  /** Tables where someone else saved this row first. */
  first: {} as Record<string, unknown>,
}));

vi.mock("next/server", () => ({ after: () => {} }));
/** A stand-in database. Every filter returns the row set for that table. */
function table(name: string) {
  const result = { data: h.tables[name] ?? null, error: null };
  const query: Record<string, unknown> = { then: (done: (v: unknown) => void) => done(result) };
  for (const step of ["select", "eq", "neq", "match", "is", "or", "order", "limit", "maybeSingle"]) query[step] = () => query;
  query.insert = (row: unknown) => {
    if (h.first[name]) {
      h.tables[name] = h.first[name];
      return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate" } });
    }
    h.saved.push([name, row]);
    const saved = { data: { id: ID }, error: null };
    return { select: () => ({ single: async () => saved }), then: (done: (v: unknown) => void) => done(saved) };
  };
  query.update = (row: unknown) => (h.saved.push([`${name} update`, row]), query);
  return query;
}
vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: { from: table, rpc: async (name: string) => (h.calls.push(name), { data: h.rpc[name], error: null }) },
  }),
}));
vi.mock("@/lib/sarvam/client", async (original) => {
  const real = await original<typeof import("@/lib/sarvam/client")>();
  return {
    ...real,
    sarvamIsReady: () => true,
    chatJson: async (request: (typeof h.requests)[0], name: string) => {
      h.requests.push(request);
      const answer = name === "mental_model_card" ? h.card : h.guide;
      if (!answer) throw new real.SarvamError("invalid");
      return answer;
    },
    chatStream: async function* (request: (typeof h.requests)[0]) {
      h.requests.push(request);
      yield "That is a ";
      yield "good point.";
      return false;
    },
  };
});
const { POST: startTalk } = await import("@/app/api/talk/route");
const { GET: connect } = await import("@/app/api/talk/[talkId]/connect/[...path]/route");
const { POST: prepare } = await import("@/app/api/talk/prepare/route");
const { POST: reply } = await import("@/app/api/talk/[talkId]/reply/route");

const { POST: makeCard } = await import("@/app/api/talk/[talkId]/card/route");

const post = (body: unknown) => new Request("http://local/", { method: "POST", body: JSON.stringify(body) });
const start = (extra = {}) => startTalk(post({ bookId: ID, chapter: 0, language: "en", mode: "type", ...extra }));
const params = (talkId = ID) => ({ params: Promise.resolve({ talkId, path: ["orgs", "evil", "workspaces", "evil", "apps", "evil", "url"] }) });
const saved = (name: string) => h.saved.filter(([t]) => t === name).map(([, row]) => row);

beforeEach(() => {
  h.reader = { id: "reader" };
  h.saved = [];
  h.first = {};
  h.calls = [];
  h.requests = [];
  h.rpc = { use_ai_allowance: 10, claim_voice_call: "ok" };
  h.guide = { question: "Why did he sleep? [1]", summary: "**A race** [2].", ideas: [{ idea: "Steady wins [1].", passage: 2 }, { idea: "Pride costs.", passage: 99 }] };
  h.tables = {
    library_entries: { furthest_chapter: 1, books: { title: "Fables", author: "", genre: "children", chapter_count: 3 } },
    chapters: { title: "The Race", paragraphs: ["A hare laughed.", "The tortoise walked."] },
    talks: null,
  };
  vi.stubEnv("SARVAM_VOICE_API_KEY", "voice-secret");
  vi.stubEnv("SARVAM_VOICE_ORG_ID", "our-org");
  vi.stubEnv("SARVAM_VOICE_WORKSPACE_ID", "our-space");
  vi.stubEnv("SARVAM_VOICE_AGENT_ID", "our-agent");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("starting a talk", () => {
  it("opens with a question, without anything that would sound odd aloud", async () => {
    const talk = await (await start()).json();
    expect(talk.lines).toEqual([{ position: 0, role: "bee", content: "Hi, I'm BookieBee! Why did he sleep?" }]);
    expect(talk.variables).toBeNull();
    const [guide] = saved("chapter_guides") as { notes: string; ideas: unknown }[];
    expect(guide.notes).toBe("A race.\n\nMain ideas:\n- Steady wins.\n- Pride costs.");
  });
  it("keeps a passage only when it exists", async () => {
    await start();
    expect((saved("chapter_guides")[0] as { ideas: unknown }).ideas).toEqual([{ text: "Steady wins.", paragraph: 1 }, { text: "Pride costs.", paragraph: null }]);
  });
  it("refuses a chapter the reader hasn't reached, and sends nothing", async () => {
    expect((await start({ chapter: 2 })).status).toBe(409);
    expect(h.requests).toEqual([]);
  });
  it("reuses a saved guide for free", async () => {
    h.tables.chapter_guides = { question: "Saved?", notes: "n", ideas: [] };
    expect((await (await start()).json()).lines[0].content).toContain("Saved?");
    expect(h.calls).toEqual([]);
    expect(h.requests).toEqual([]);
  });
  it("asks the question that was saved first when two were made at once", async () => {
    h.first.chapter_guides = { question: "The podcast's question?", notes: "n", ideas: [] };
    expect((await (await start()).json()).lines[0].content).toContain("The podcast's question?");
    expect(console.error).not.toHaveBeenCalled();
  });
  it("still works when the guide is unusable, and doesn't save it", async () => {
    h.guide = null;
    expect((await (await start()).json()).lines[0].content).toContain("What stayed with you most");
    expect(saved("chapter_guides")).toEqual([]);
  });
  it("picks up an unfinished typed talk, in order", async () => {
    h.tables.talks = { id: ID, talk_lines: [{ position: 1, role: "reader", content: "b" }, { position: 0, role: "bee", content: "a" }] };
    expect((await (await start()).json()).lines.map((l: { content: string }) => l.content)).toEqual(["a", "b"]);
    expect(saved("talks")).toEqual([]);
  });
  it("gives the voice agent its variables, and a medical note for study books", async () => {
    (h.tables.library_entries as { books: { genre: string } }).books.genre = "study";
    const { variables } = await (await start({ mode: "voice" })).json();
    expect(Object.keys(variables).sort()).toEqual(["book_title", "chapter_notes", "chapter_title", "opening_question", "reader_level", "special_note"]);
    expect(variables.special_note).toContain("medical advice");
  });
  it("adds the talk, the reader's marks and earlier ideas once the agent can look in the book", async () => {
    vi.stubEnv("SARVAM_TOOL_SECRET", "secret");
    h.tables.annotations = [{ quote: "He lay down\nto sleep.", note: "" }, { quote: "", note: "Like my exams" }];
    h.tables.cards = [{ name: "Compounding", idea: "Small gains grow.", book_title: "Money" }];
    const { variables } = await (await start({ mode: "voice" })).json();
    expect(variables).toMatchObject({
      talk_id: ID, book_language: "English",
      reader_marks: '- marked "He lay down to sleep."\n- wrote "Like my exams"', earlier_ideas: "- Compounding (from Money): Small gains grow.",
    });
    expect(JSON.stringify(variables)).not.toContain('"secret"');
  });
  it("gets the opening question ready ahead of time, only for a chapter the reader has reached", async () => {
    const ready = (chapter: number) => prepare(post({ bookId: ID, chapter, language: "en" }));
    expect((await ready(0)).status).toBe(204);
    expect(saved("chapter_guides")).toHaveLength(1);
    expect(saved("talks")).toEqual([]);
    h.requests = [];
    expect((await ready(2)).status).toBe(204);
    h.rpc.use_ai_allowance = -1;
    expect((await ready(0)).status).toBe(204);
    expect(h.requests).toEqual([]);
    h.reader = null;
    expect((await ready(0)).status).toBe(401);
  });
  it("says when voice isn't set up or the daily allowance is gone", async () => {
    vi.stubEnv("SARVAM_VOICE_AGENT_ID", "");
    expect((await start({ mode: "voice" })).status).toBe(503);
    h.rpc.use_ai_allowance = -1;
    expect((await start()).status).toBe(429);
  });
  it("needs a signed-in reader and a sensible request", async () => {
    expect((await start({ language: "xx" })).status).toBe(400);
    h.reader = null;
    expect((await start()).status).toBe(401);
  });
});

describe("connecting voice", () => {
  const answer = vi.fn<typeof fetch>();
  beforeEach(() => {
    h.tables.talks = { voice_at: null };
    answer.mockReset().mockImplementation(async () => Response.json({ url: "wss://voice.example/one-time", reference_id: "ref", api_key: "voice-secret" }));
    vi.stubGlobal("fetch", answer);
  });
  const get = () => connect(new Request("http://local/"), params());

  it("uses only our agent, whatever the browser asks for, and never returns the key", async () => {
    const response = await get();
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ url: "wss://voice.example/one-time", reference_id: "ref" });
    expect(text).not.toContain("voice-secret");
    const [url, options] = answer.mock.calls[0];
    expect(String(url)).toBe("https://apps.sarvam.ai/api/app-runtime/orgs/our-org/workspaces/our-space/apps/our-agent/url?interaction_type=call");
    expect(new Headers(options?.headers).get("X-API-Key")).toBe("voice-secret");
  });
  it.each([["reader_limit", 429], ["shared_limit", 429], ["used", 409], ["missing", 404]])("gives no address when the database says %s", async (result, status) => {
    h.rpc.claim_voice_call = result;
    const response = await get();
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain("wss:");
  });
  it("doesn't use up the allowance when Sarvam can't connect", async () => {
    answer.mockImplementation(async () => new Response("no", { status: 402 }));
    const response = await get();
    expect(response.status).toBe(503);
    expect((await response.json()).message).toContain("credits");
    expect(h.calls).toEqual([]);
  });
  it("refuses an address that isn't secure", async () => {
    answer.mockImplementation(async () => Response.json({ url: "http://voice.example", reference_id: "ref" }));
    expect((await get()).status).toBe(503);
  });
  it("refuses someone else's talk and signed-out visitors without calling Sarvam", async () => {
    h.tables.talks = null;
    expect((await get()).status).toBe(404);
    h.reader = null;
    expect((await get()).status).toBe(401);
    expect(answer).not.toHaveBeenCalled();
  });
});

describe("talking by typing", () => {
  beforeEach(() => {
    h.tables.talks = { book_id: ID, chapter_position: 0, language: "en", finished_at: null, talk_lines: [{ position: 0, role: "bee", content: "Why?" }] };
    h.tables.chapter_guides = { question: "Why?", notes: "A race.", ideas: [] };
  });
  const say = (text = "He was proud.", position?: number) => reply(post({ text, position }), params());

  it("streams an answer and saves both turns in order", async () => {
    const text = await (await say()).text();
    expect(text.trim().split("\n").map((l) => JSON.parse(l).type)).toEqual(["text", "text", "done"]);
    expect(saved("talk_lines")).toEqual([[
      { talk_id: ID, position: 1, role: "reader", content: "He was proud." },
      { talk_id: ID, position: 2, role: "bee", content: "That is a good point." },
    ]]);
  });
  it("gives back the saved answer when a reply is sent again after the connection dropped", async () => {
    (h.tables.talks as { talk_lines: unknown[] }).talk_lines.push({ position: 1, role: "reader", content: "Yes." }, { position: 2, role: "bee", content: "Tell me more." });
    const events = (await (await say("Yes.", 1)).text()).trim().split("\n").map((l) => JSON.parse(l));
    expect(events.map((e) => e.text ?? e.type)).toEqual(["Tell me more.", "done"]);
    expect(h.requests).toEqual([]);
    expect(saved("talk_lines")).toEqual([]);
    // Saying the same thing twice in a row is still two replies.
    await (await say("Yes.", 3)).text();
    expect(saved("talk_lines")).toMatchObject([[{ position: 3, content: "Yes." }, { position: 4 }]]);
  });
  it("tells the model never to invent the reader's example or spoil the book", async () => {
    await (await say()).text();
    const [{ messages }] = h.requests;
    expect(messages[0].content).toContain("Never make up the reader's example");
    expect(messages[0].content).toContain("what happens after this chapter");
    expect(messages.at(-1)).toEqual({ role: "user", content: "He was proud." });
    expect(messages[1].role).toBe("user");
  });
  it("asks for the reader's own example by their second answer, and keeps it short", async () => {
    await (await say()).text();
    expect(h.requests[0].messages[0].content).toContain("ask one follow-up");
    expect(h.requests[0].messages[0].content).toContain("at most two short sentences");
    (h.tables.talks as { talk_lines: unknown[] }).talk_lines.push({ position: 1, role: "reader", content: "Pride." }, { position: 2, role: "bee", content: "And then?" });
    await (await say()).text();
    expect(h.requests[1].messages[0].content).toContain("in their own life");
  });
  it("stops at a finished or very long conversation", async () => {
    Object.assign(h.tables.talks as object, { finished_at: "2026-12-26" });
    expect((await say()).status).toBe(409);
    Object.assign(h.tables.talks as object, { finished_at: null, talk_lines: Array.from({ length: 60 }, (_, position) => ({ position, role: "bee", content: "x" })) });
    expect((await say()).status).toBe(409);
  });
  it("refuses empty messages and other readers' talks", async () => {
    expect((await say("  ")).status).toBe(400);
    h.tables.talks = null;
    expect((await say()).status).toBe(404);
  });
});

describe("making a card", () => {
  const draft = { fields: { name: "Saved" }, source: null, links: [] };
  beforeEach(() => {
    h.tables.talks = {
      book_id: ID, chapter_position: 0, language: "en", card_drafts: null, cards: null,
      talk_lines: [{ position: 1, role: "reader", content: "I practise a little every day." }, { position: 0, role: "bee", content: "Why?" }],
    };
    h.tables.chapter_guides = { question: "Why?", notes: "A race.", ideas: [{ text: "Steady wins.", paragraph: 1 }] };
    h.tables.cards = [{ id: "old", name: "Compounding", idea: "Small gains grow.", book_title: "Money" }];
    h.card = {
      name: "Steady wins", idea: "Small steps add up.", use_when: "", fails_when: "", from_idea: 1,
      example: { line: 1, words: "I practise a little every day" }, next_step: { line: 0, words: "Run a marathon" }, links: [{ card: 1, reason: "Both grow slowly." }],
    };
  });
  const make = () => makeCard(post({}), params());

  it("drafts from the conversation, saves the draft, and keeps no card", async () => {
    const card = await (await make()).json();
    expect(card.fields).toMatchObject({ name: "Steady wins", my_example: "I practise a little every day", next_step: "" });
    expect(card.source).toEqual({ paragraph: 1, quote: "The tortoise walked." });
    expect(card.links).toEqual([{ id: "old", name: "Compounding", reason: "Both grow slowly." }]);
    expect(saved("card_drafts")).toEqual([{ talk_id: ID, content: card }]);
    expect(saved("cards")).toEqual([]);
    expect(saved("talks update")).toEqual([{ finished_at: expect.any(String) }]);
  });
  it("sends the conversation in order", async () => {
    await make();
    expect(h.requests[0].messages[1].content).toContain("[0] BookieBee: Why?\n[1] Reader: I practise a little every day.");
  });
  it("shows the draft that was saved first when two were made at once", async () => {
    const insertFirst = { content: draft };
    h.first.card_drafts = insertFirst;
    expect(await (await make()).json()).toEqual(draft);
    expect(console.error).not.toHaveBeenCalled();
  });
  it("reuses a saved draft for free", async () => {
    Object.assign(h.tables.talks as object, { card_drafts: { content: draft } });
    expect(await (await make()).json()).toEqual(draft);
    expect(h.calls).toEqual([]);
    expect(h.requests).toEqual([]);
  });
  it("needs something the reader said, and allows one card for each talk", async () => {
    Object.assign(h.tables.talks as object, { cards: { id: "kept" } });
    expect((await make()).status).toBe(409);
    Object.assign(h.tables.talks as object, { cards: null, talk_lines: [{ position: 0, role: "bee", content: "Why?" }] });
    expect((await make()).status).toBe(409);
    expect(h.requests).toEqual([]);
  });
  it("saves nothing when the answer is unusable or the allowance is gone", async () => {
    h.card = null;
    expect((await make()).status).toBe(503);
    h.rpc.use_ai_allowance = -1;
    expect((await make()).status).toBe(429);
    expect(saved("card_drafts")).toEqual([]);
  });
  it("refuses other readers' talks and signed-out visitors", async () => {
    h.tables.talks = null;
    expect((await make()).status).toBe(404);
    h.reader = null;
    expect((await make()).status).toBe(401);
  });
});
