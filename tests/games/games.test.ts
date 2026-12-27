import { describe, expect, it } from "vitest";
import list from "@/lib/games/ladder-words.json";
import { makeLadder, oneApart, shortest, stepProblem } from "@/lib/games/ladder";
import { letters, makeGuess, makeMatch } from "@/lib/games/puzzles";
import { checkWords } from "@/lib/words/check";

const all = new Set(list.all.split(" "));
const common = list.common.split(" ");

describe("Word Ladder", () => {
  it("rejects the example in the roadmap, which changes two letters at once", () => {
    expect(oneApart("cold", "cord")).toBe(true);
    expect(oneApart("cold", "corm")).toBe(false);
    expect(oneApart("cold", "colds")).toBe(false);
  });
  it("explains what is wrong with a step", () => {
    expect(stepProblem("cold", "cord", all)).toBe("");
    expect(stepProblem("cold", "col", all)).toMatch(/4 letters/);
    expect(stepProblem("cold", "cold", all)).toMatch(/already/);
    expect(stepProblem("cold", "ward", all)).toMatch(/just one letter/);
    expect(stepProblem("cold", "cxld", all)).toMatch(/word list/);
  });
  it("always makes a puzzle that can be solved with everyday words", () => {
    expect(common.every((w) => all.has(w))).toBe(true);
    for (const steps of [3, 5]) {
      for (let n = 0; n < 25; n++) {
        const { start, target, best } = makeLadder(common, steps);
        const path = shortest(start, target, new Set(common))!;
        expect(path.length - 1).toBe(best);
        path.slice(1).forEach((word, i) => expect(stepProblem(path[i], word, all)).toBe(""));
      }
    }
    expect(shortest("cold", "warm", all)!.length).toBe(5);
  });
  it("finds no way when there is none", () => expect(shortest("cold", "warm", new Set(["cold", "warm"]))).toBeNull());
});

const words = ["storm", "lantern", "harbour", "keeper", "tide", "brass", "anchor"].map((word, paragraph) => ({ word, meaning: `meaning ${paragraph}`, clue: `clue ${paragraph}`, paragraph }));

describe("Word games", () => {
  it("counts Tamil letters as readers do", () => expect(letters("காற்று")).toEqual(["கா", "ற்", "று"]));
  it("deals six pairs", () => {
    const { cards } = makeMatch(words);
    expect(cards).toHaveLength(12);
    for (let pair = 0; pair < 6; pair++) expect(cards.filter((c) => c.pair === pair).map((c) => c.word).sort()).toEqual([false, true]);
  });
  it("gives every letter needed plus two more, and keeps the words apart", () => {
    const { puzzle, answers } = makeGuess(words);
    expect(answers).toHaveLength(5);
    puzzle.items.forEach(({ tiles, size }, i) => {
      expect(tiles).toHaveLength(size + 2);
      const left = [...tiles];
      letters(answers[i]).forEach((l) => left.splice(left.indexOf(l), 1));
      expect(left).toHaveLength(2);
    });
    expect(JSON.stringify(puzzle)).not.toContain(answers[0]);
  });
});

describe("Checking a chapter's words", () => {
  const text = ["The Storm broke the lantern by the harbour.", "Its keeper watched the tide and the anchor of brass."];
  const raw = ["storm", "lantern", "harbour", "keeper", "tide", "brass"].map((word, i) => ({ word, meaning: `sense number ${i}`, clue: `A hint, number ${i}` }));
  it("notes where each word is", () => expect(checkWords(raw, text)!.map((w) => w.paragraph)).toEqual([0, 0, 0, 1, 1, 1]));
  it.each([
    ["isn't in the chapter", { word: "volcano" }],
    ["is only part of a longer word", { word: "harb" }],
    ["is two words", { word: "the tide" }],
    ["is given away by its clue", { clue: "What a storm brings" }],
    ["has a meaning that says it", { meaning: "stormy weather" }],
    ["repeats another", { word: "lantern" }],
  ])("drops a word that %s", (_, change) => expect(checkWords([{ ...raw[0], ...change }, ...raw.slice(1)], text)).toBeNull());
  it("finds Tamil words whole", () => {
    const tamil = ["கடல்", "அலை", "விளக்கு", "படகு", "மழை", "காற்று"];
    const check = (list: string[]) => checkWords(list.map((word, i) => ({ word, meaning: `sense ${i}`, clue: `A hint ${i}` })), [tamil.join(" ") + "."]);
    expect(check(tamil)).toHaveLength(6);
    // "கட" is only the start of "கடல்".
    expect(check(["கட", ...tamil.slice(1)])).toBeNull();
  });
});
