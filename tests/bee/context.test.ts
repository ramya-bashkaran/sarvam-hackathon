import { describe, expect, it } from "vitest";
import { aroundFocus, keywords, numberPassages } from "@/lib/bee/context";
import { buildMessages } from "@/lib/bee/prompts";
import { answerParts, beeRequest, usedSources } from "@/lib/bee/types";

const sources = [{ label: 1, chapter: 0, paragraph: 4 }, { label: 2, chapter: 1, paragraph: 0 }];
const id = "10000000-0000-4000-8000-000000000001";

describe("links in answers", () => {
  it("keeps real passages and drops made-up ones", () => {
    expect(answerParts("She left [1]. He stayed [9][2, 7].", sources)).toEqual([
      { text: "She left" }, { source: sources[0] }, { text: ". He stayed" }, { source: sources[1] }, { text: "." },
    ]);
    expect(usedSources("Only this [2] and [8]", sources)).toEqual([sources[1]]);
  });
  it("hides a link that is still arriving", () => expect(answerParts("She left [1", sources)).toEqual([{ text: "She left" }]));
  it("cuts a long row of links to three, and starts again after more text", () => {
    const many = [1, 2, 3, 4, 5].map((label) => ({ label, chapter: 0, paragraph: label }));
    const links = answerParts("First. [1] [2] [2] [3] [4] [5] Then [4].", many).flatMap((p) => ("source" in p ? [p.source.label] : []));
    expect(links).toEqual([1, 2, 3, 4]);
  });
  it("never turns markup into anything but text", () => expect(answerParts("<img onerror=x> **bold**", [])).toEqual([{ text: "<img onerror=x> bold" }]));
});

describe("finding passages", () => {
  it("picks useful words in English and Tamil", () => {
    expect(keywords("Why did the captain open that door?")).toEqual(["captain", "open", "door"]);
    expect(keywords("கேப்டனுக்கு என்ன ஆனது?")[0]).toBe("கேப்டனுக்கு".slice(0, -3));
  });
  it("grows around the reader's place and stays in budget", () => {
    const paragraphs = Array(20).fill("x".repeat(100));
    const { from, to } = aroundFocus(paragraphs, 10, 500);
    expect(to - from).toBe(5);
    expect(from <= 10 && to > 10).toBe(true);
    expect(aroundFocus(paragraphs, 99, 1e6)).toEqual({ from: 0, to: 20 });
    expect(aroundFocus(["x".repeat(900)], 0, 10)).toEqual({ from: 0, to: 1 });
  });
});

describe("the prompt", () => {
  const request = beeRequest.parse({ bookId: id, chapter: 1, action: "ask", question: "Who came?" });
  const build = (part = {}, genre = "fantasy") => buildMessages({
    request: { ...request, ...part }, book: { title: "T", author: "", genre }, chapterTitle: "C", lastChapter: 1, level: "beginner",
    passages: numberPassages([{ chapter: 1, paragraph: 0, text: "They came." }]).text, history: [{ role: "bee", content: "Earlier answer [4]." }],
  });
  it("sets the spoiler limit, and lifts it only when asked", () => {
    expect(build()[0].content).toContain("has reached chapter 2. Never reveal");
    expect(build({ wholeBook: true })[0].content).not.toContain("Never reveal");
  });
  it("drops old passage numbers, which now mean something else", () => expect(build()[1].content).toBe("Earlier answer."));
  it("adds the health note for study books only", () => {
    expect(build({}, "study")[0].content).toContain("medical advice");
    expect(build()[0].content).not.toContain("medical advice");
  });
});

describe("requests", () => {
  it.each([
    [{ action: "ask" }, false], [{ action: "explain" }, false], [{ action: "summarise" }, true], [{ action: "explain", quote: "hi" }, true],
    [{ action: "ask", question: "x".repeat(1001) }, false], [{ action: "ask", question: "hi", chapter: -1 }, false], [{ action: "hack", question: "hi" }, false],
  ])("%j is valid: %s", (part, valid) => expect(beeRequest.safeParse({ bookId: id, chapter: 0, ...part }).success).toBe(valid));
});
