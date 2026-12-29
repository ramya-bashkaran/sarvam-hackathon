// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftCard } from "@/lib/cards/draft";
import { findOwnWords, findPassage } from "@/lib/cards/own";
import { evidence, fits, supported } from "@/lib/check";
import { agrees, askWhich } from "@/lib/quiz/check";
import { writeQuiz } from "@/lib/quiz/write";

const fetchMock = vi.fn();
let allowed = true;
const supabase = { rpc: async () => ({ data: allowed, error: null }) } as unknown as SupabaseClient;
const prism = (answers: object) => Response.json({ answers });
const model = (content: object) => Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
const sent = (n: number) => JSON.parse(fetchMock.mock.calls[n][1].body);

beforeEach(() => {
  allowed = true;
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SARVAM_API_KEY", "k");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("what Prism reads", () => {
  it("reads a whole chapter when it fits", () => expect(evidence(["One.", "Two."])).toBe("One.\nTwo."));
  it("reads only around the paragraphs that matter in a long one", () => {
    const long = Array.from({ length: 100 }, (_, i) => `P${i} ${"x".repeat(1000)}`);
    const part = evidence(long, [50])!;
    expect([part.includes("P47 "), part.includes("P53 "), part.includes("P54 ")]).toEqual([true, true, false]);
    expect(evidence(long)).toBeNull();
  });
});

describe("chapter notes", () => {
  const ideas = [{ text: "Kindness brings spring.", paragraph: 0 }, { text: "The giant was a doctor.", paragraph: 1 }];
  it("leaves out an idea the chapter doesn't support", async () => {
    fetchMock.mockResolvedValueOnce(prism({ idea_1: { type: "noul", noul: 0.93 }, idea_2: { type: "noul", noul: 0.04 } }));
    expect(await supported(supabase, ["A.", "B."], ideas)).toEqual([ideas[0]]);
  });
  it("finds the paragraph for an idea that came without one, in the same request", async () => {
    const lost = [{ text: "Kindness brings spring.", paragraph: null }, { text: "Sharing helps.", paragraph: null }, { text: "Walls keep joy out.", paragraph: 0 }];
    fetchMock.mockResolvedValueOnce(prism({
      idea_1: { noul: 0.9 }, idea_2: { noul: 0.9 }, idea_3: { noul: 0.9 },
      place_1: { probabilities: { p0: 0.1, p1: 0.8, none: 0.1 } }, place_2: { probabilities: { p0: 0.2, p1: 0.2, none: 0.6 } },
    }));
    expect((await supported(supabase, ["A wall.", "Spring came."], lost)).map((i) => i.paragraph)).toEqual([1, null, 0]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Object.keys(sent(0).questions)).toEqual(["idea_1", "place_1", "idea_2", "place_2", "idea_3"]);
    expect(sent(0).questions.place_1.criteria.p1).toContain("Spring came.");
  });
  it("doesn't look for paragraphs in a chapter with too many", async () => {
    fetchMock.mockResolvedValueOnce(prism({ idea_1: { noul: 0.9 } }));
    await supported(supabase, Array.from({ length: 251 }, () => "A."), [{ text: "x", paragraph: null }]);
    expect(Object.keys(sent(0).questions)).toEqual(["idea_1"]);
  });
  it.each([
    ["Prism doubts them all", () => fetchMock.mockResolvedValueOnce(prism({ idea_1: { noul: 0 }, idea_2: { noul: 0 } }))],
    ["Prism fails", () => fetchMock.mockResolvedValueOnce(new Response("", { status: 500 }))],
    ["today's limit is used up", () => { allowed = false; }],
  ])("keeps every idea when %s", async (_, set) => {
    set();
    expect(await supported(supabase, ["A."], ideas)).toEqual(ideas);
    expect(fetchMock.mock.calls.length).toBeLessThan(2);
  });
});

it("keeps a summary only when the chapter supports it", async () => {
  fetchMock.mockResolvedValueOnce(prism({ fits: { noul: 0.1 } }));
  expect(await fits(supabase, ["A."], "- B")).toBe(false);
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  expect(await fits(supabase, ["A."], "- B")).toBe(true);
});

describe("quizzes", () => {
  it("doesn't tell Prism our answer", () => {
    const asked = askWhich({ type: "choice", question: "Who came?", options: ["Hail", "Rain"] });
    expect(asked.criteria).toMatchObject({ option_1: "Hail", option_2: "Rain", unsure: expect.any(String) });
    expect(JSON.stringify(asked)).not.toContain("answer\":");
  });
  it("trusts a question only when Prism picks the same option", () => {
    const key = { answer: 1, why: "", paragraph: 0 };
    expect(agrees(key, { option_1: 0.1, option_2: 0.8, unsure: 0.1 })).toBe(true);
    expect(agrees(key, { option_1: 0.7, option_2: 0.2, unsure: 0.1 })).toBe(false);
    expect(agrees(key, { option_1: 0.1, option_2: 0.4, unsure: 0.5 })).toBe(false);
    expect(agrees(key, undefined)).toBe(true);
  });

  const words = ["orchard", "lantern", "harbour", "sparrow", "mountain", "blanket"];
  const input = {
    book: { title: "T", author: "", genre: "fantasy", chapter_count: 1 }, language: "en" as const, difficulty: 1 as const, before: [],
    chapter: { title: "C", paragraphs: words.map((w) => `They walked to the ${w} before the evening came.`) },
  };
  const quiz = { questions: words.map((w, i) => ({ type: "choice", question: `Where did they walk to on day ${i + 1}?`, options: [w, "A zoo", "A shop", "A temple"], answer: w, passage: i + 1, why: `They walked to the ${w}.` })) };
  /** Prism picks the right option for all but the questions named here. */
  const taking = (wrong: number[]) => prism(Object.fromEntries(Object.entries(sent(1).questions as Record<string, { criteria: Record<string, string> }>).map(([id, q], i) => {
    const right = Object.keys(q.criteria).find((k) => q.criteria[k] === words[i])!;
    return [id, { probabilities: wrong.includes(i) ? { unsure: 0.9 } : { [right]: 0.9 } }];
  })));
  it("leaves out questions Prism answers differently", async () => {
    fetchMock.mockResolvedValueOnce(model(quiz)).mockImplementationOnce(async () => taking([0, 2]));
    const { questions } = await writeQuiz(supabase, input);
    expect(questions).toHaveLength(4);
    expect(questions.map((q) => q.question).join()).not.toMatch(/day [13]\?/);
  });
  it("still gives a quiz when too few are left", async () => {
    fetchMock.mockResolvedValueOnce(model(quiz)).mockImplementationOnce(async () => taking([0, 1, 2, 3]));
    expect((await writeQuiz(supabase, input)).questions).toHaveLength(5);
  });
  it("keeps a question whose quote was translated too, but only when Prism agrees", async () => {
    const telugu = { questions: words.map((w, i) => ({ type: "choice", question: `${i + 1}వ రోజు వాళ్ళు ఎక్కడికి నడిచారు?`, options: [w, "జూ", "షాపు", "గుడి"], answer: w, passage: i + 1, why: "వాళ్ళు అక్కడికి నడిచారు.", proof: "సాయంత్రం రాకముందే వాళ్ళు నడిచారు" })) };
    telugu.questions.forEach((q, i) => { q.options[0] = q.answer = ["తోట", "దీపం", "రేవు", "పిచ్చుక", "కొండ", "దుప్పటి"][i]; });
    const taken = (wrong: number[]) => prism(Object.fromEntries(Object.entries(sent(fetchMock.mock.calls.length - 1).questions as Record<string, { criteria: Record<string, string> }>).map(([id, q], i) => {
      const right = Object.keys(q.criteria).find((o) => q.criteria[o] === telugu.questions[i].answer)!;
      return [id, { probabilities: wrong.includes(i) ? { unsure: 0.9 } : { [right]: 0.9 } }];
    })));
    fetchMock.mockResolvedValueOnce(model(telugu)).mockImplementationOnce(async () => taken([0]));
    expect((await writeQuiz(supabase, { ...input, language: "te" })).questions.map((q) => q.question).join()).not.toContain("1వ");
    fetchMock.mockResolvedValueOnce(model(telugu)).mockImplementationOnce(async () => taken([0, 1, 2, 3]));
    await expect(writeQuiz(supabase, { ...input, language: "te" })).rejects.toThrow();
    fetchMock.mockResolvedValueOnce(model(telugu)).mockRejectedValueOnce(new Error("offline"));
    await expect(writeQuiz(supabase, { ...input, language: "te" })).rejects.toThrow();
  });
});

describe("cards", () => {
  const card = (idea: string) => model({ name: "N", idea, use_when: "U", fails_when: "", from_idea: 0, example: { line: 0, words: "" }, next_step: { line: 0, words: "" }, links: [] });
  const input = { book: { title: "T", genre: "fantasy" }, chapter: { title: "C", paragraphs: ["A."] }, language: "en" as const, guide: { question: "", notes: "", ideas: [] }, lines: [], others: [] };
  it("writes a card once more when nothing supports its idea", async () => {
    fetchMock.mockResolvedValueOnce(card("Buy gold.")).mockResolvedValueOnce(card("Share what you have."));
    const spend = vi.fn(async () => {});
    const { fields } = await draftCard({ ...input, spend, holds: async (idea) => idea !== "Buy gold." });
    expect(fields.idea).toBe("Share what you have.");
    expect(spend).toHaveBeenCalledTimes(1);
    expect(sent(1).messages[0].content).toContain('"Buy gold."');
  });
  it("keeps the first card when a second can't be made", async () => {
    fetchMock.mockResolvedValueOnce(card("Buy gold."));
    const draft = await draftCard({ ...input, holds: async () => false, spend: async () => { throw new Error("limit"); } });
    expect(draft.fields.idea).toBe("Buy gold.");
  });
});

describe("the reader's own words on a card", () => {
  const lines = [
    { position: 0, role: "bee" as const, content: "Why a wall?" }, { position: 1, role: "reader" as const, content: "He felt safe." },
    { position: 2, role: "bee" as const, content: "Has that happened to you?" }, { position: 3, role: "reader" as const, content: "I keep my notes to myself." },
    { position: 4, role: "bee" as const, content: "And now?" }, { position: 5, role: "reader" as const, content: "I will share them on Fridays." },
  ];
  const empty = { name: "Walls", idea: "Walls keep joy out.", use_when: "", fails_when: "", my_example: "", next_step: "" };
  it("fills in lines the draft missed", async () => {
    fetchMock.mockResolvedValueOnce(prism({ my_example: { probabilities: { line_3: 0.9, none: 0.1 } }, next_step: { probabilities: { line_5: 0.8, none: 0.2 } } }));
    expect(await findOwnWords(supabase, lines, empty)).toMatchObject({ my_example: "I keep my notes to myself.", next_step: "I will share them on Fridays." });
    expect(Object.keys(sent(0).questions.my_example.criteria)).toEqual(["line_1", "line_3", "line_5", "none"]);
  });
  it("leaves them empty when Prism isn't sure, or can't answer", async () => {
    fetchMock.mockResolvedValueOnce(prism({ my_example: { probabilities: { line_3: 0.4, none: 0.6 } }, next_step: { probabilities: { none: 1 } } }));
    expect(await findOwnWords(supabase, lines, empty)).toEqual(empty);
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await findOwnWords(supabase, lines, empty)).toEqual(empty);
  });
  it("takes out an example that only repeats the next step", async () => {
    const twice = { ...empty, my_example: "share them on Fridays", next_step: "I will share them on Fridays." };
    fetchMock.mockResolvedValueOnce(prism({ my_example: { probabilities: { line_3: 0.9, none: 0.1 } } }));
    expect(await findOwnWords(supabase, lines, twice)).toMatchObject({ my_example: "I keep my notes to myself.", next_step: twice.next_step });
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect((await findOwnWords(supabase, lines, twice)).my_example).toBe("");
  });
  it("asks again about an example from the line on the chapter", async () => {
    const opening = { ...empty, my_example: "He felt safe.", next_step: "I will share them on Fridays." };
    fetchMock.mockResolvedValueOnce(prism({ my_example: { probabilities: { line_3: 0.9, none: 0.1 } } }));
    expect((await findOwnWords(supabase, lines, opening)).my_example).toBe("I keep my notes to myself.");
    fetchMock.mockResolvedValueOnce(prism({ my_example: { probabilities: { line_1: 0.9, none: 0.1 } } }));
    expect((await findOwnWords(supabase, lines, opening)).my_example).toBe("He felt safe.");
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect((await findOwnWords(supabase, lines, opening)).my_example).toBe("He felt safe.");
  });
  it("asks nothing when both are there, or after a single answer", async () => {
    const full = { ...empty, my_example: "A", next_step: "B" };
    expect(await findOwnWords(supabase, lines, full)).toEqual(full);
    expect(await findOwnWords(supabase, lines.slice(0, 2), empty)).toEqual(empty);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the passage behind a card", () => {
  const paragraphs = ["The Giant built a wall.", "Snow covered the garden.", "The children came back."];
  const ideas = [{ text: "Walls keep others out", paragraph: 0 }, { text: "Not in the chapter", paragraph: null }, { text: "Welcoming others brings spring", paragraph: 2 }];
  const card = { name: "Open up", idea: "Sharing brings joy back." };
  it("is the book's own words, from the idea Prism picked", async () => {
    fetchMock.mockResolvedValueOnce(prism({ from: { probabilities: { idea_1: 0.1, idea_2: 0.8, none: 0.1 } } }));
    expect(await findPassage(supabase, card, ideas, paragraphs)).toEqual({ paragraph: 2, quote: "The children came back." });
  });
  it("stays empty when nothing fits, or Prism can't answer", async () => {
    fetchMock.mockResolvedValueOnce(prism({ from: { probabilities: { idea_1: 0.3, idea_2: 0.3, none: 0.4 } } }));
    expect(await findPassage(supabase, card, ideas, paragraphs)).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await findPassage(supabase, card, ideas, paragraphs)).toBeNull();
    expect(await findPassage(supabase, card, [ideas[1]], paragraphs)).toBeNull();
  });
});
