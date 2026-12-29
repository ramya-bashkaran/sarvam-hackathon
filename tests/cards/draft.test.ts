// @vitest-environment node
import { describe, expect, it } from "vitest";
import { checkDraft } from "@/lib/cards/draft";

const context = {
  chapter: { title: "The Race", paragraphs: ["A hare laughed.", "The tortoise walked."] },
  guide: { question: "Why?", notes: "", ideas: [{ text: "Steady wins.", paragraph: 1 }, { text: "Pride costs.", paragraph: null }, { text: "Gone.", paragraph: 40 }] },
  lines: [
    { position: 0, role: "bee" as const, content: "Maybe you once rushed an exam?" },
    { position: 1, role: "reader" as const, content: "I practise veena ten minutes a day, and it adds up." },
    { position: 2, role: "bee" as const, content: "You could try that with running." },
    { position: 3, role: "reader" as const, content: "நான் தினமும் பத்து நிமிடம் ஓடுவேன்." },
  ],
  others: [{ id: "a", name: "Compounding", idea: "", book_title: "" }, { id: "b", name: "Humility", idea: "", book_title: "" }],
};
const none = { line: 0, words: "" };
const answer = { name: "Steady wins", idea: "Small steps add up.", use_when: "Learning.", fails_when: "", from_idea: 1, example: none, next_step: none, links: [] as { card: number; reason: string }[] };
const check = (changes: Partial<typeof answer>) => checkDraft({ ...answer, ...changes }, context);

describe("the reader's example and next step", () => {
  it("uses the reader's exact words", () => {
    const { fields } = check({ example: { line: 1, words: "I practise veena ten minutes a day" }, next_step: { line: 3, words: "நான் தினமும் பத்து நிமிடம் ஓடுவேன்" } });
    expect(fields.my_example).toBe("I practise veena ten minutes a day");
    expect(fields.next_step).toBe("நான் தினமும் பத்து நிமிடம் ஓடுவேன்");
  });
  it("replaces reworded text with what the reader really said", () => {
    expect(check({ example: { line: 1, words: "I won a veena contest by practising" } }).fields.my_example).toBe(context.lines[1].content);
  });
  it("finds the line when the words are right and the number is wrong", () => {
    expect(check({ example: { line: 0, words: "I practise veena ten minutes a day" } }).fields.my_example).toBe("I practise veena ten minutes a day");
  });
  it.each([
    ["a line BookieBee said", { line: 0, words: "you once rushed an exam" }],
    ["a line that doesn't exist", { line: 9, words: "I once ran a marathon" }],
    ["no line at all", { line: 0, words: "I once ran a marathon" }],
    ["a line with nothing picked out", { line: 1, words: " " }],
  ])("stays empty for %s", (_, example) => {
    const { fields } = check({ example, next_step: example });
    expect([fields.my_example, fields.next_step]).toEqual(["", ""]);
  });
});

describe("the source passage", () => {
  it("comes from the chapter, not the model", () => {
    expect(check({}).source).toEqual({ paragraph: 1, quote: "The tortoise walked." });
  });
  it.each([0, 2, 3, 9, -1, 1.5])("is left out when idea %s has no real passage", (from_idea) => {
    expect(check({ from_idea }).source).toBeNull();
  });
});

describe("links and text", () => {
  it("links only to the reader's own cards, once each", () => {
    const links = [{ card: 2, reason: "Both are about pride." }, { card: 2, reason: "Again." }, { card: 7, reason: "Made up." }, { card: 0, reason: "None." }];
    expect(check({ links }).links).toEqual([{ id: "b", name: "Humility", reason: "Again." }]);
  });
  it("removes Markdown and passage numbers, and fits the database", () => {
    const { fields } = check({ name: "**Steady** [1]", idea: "x".repeat(3000) });
    expect(fields.name).toBe("Steady");
    expect(fields.idea).toHaveLength(1000);
  });
});
