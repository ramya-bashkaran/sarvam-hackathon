import { describe, expect, it } from "vitest";
import { allMatched, deal, isMatch, tidyPairs } from "@/lib/games/memory";
import { sameWord, tidyPuzzle } from "@/lib/games/guess";

const CHAPTER = ["Pip met Estella at Satis House, where Miss Havisham lived in her wedding dress.", "Joe the blacksmith never forgot the forge."];
const PAIRS = [
  { term: "Pip", meaning: "The boy who tells the story" },
  { term: "Estella", meaning: "A proud girl raised by Miss Havisham" },
  { term: "Satis House", meaning: "The old house where Miss Havisham lives" },
  { term: "Joe", meaning: "The kind blacksmith" },
  { term: "forge", meaning: "Where Joe hammers iron" },
];

describe("memory pairs", () => {
  it("keeps good pairs, at most six", () => {
    expect(tidyPairs(PAIRS, CHAPTER)).toHaveLength(5);
    const many = [...PAIRS, { term: "Havisham", meaning: "A rich woman who stopped her clocks" }, { term: "wedding", meaning: "The dress she still wears" }];
    expect(tidyPairs(many, CHAPTER)).toHaveLength(6);
  });
  it("drops a term the chapter never uses, and a pair that repeats another", () => {
    const odd = [{ term: "Gandalf", meaning: "A wizard from another book" }, { term: "pip", meaning: "A different meaning" }, { term: "Joe", meaning: "The kind blacksmith" }];
    expect(tidyPairs([...PAIRS, ...odd], CHAPTER)!.map((p) => p.term)).toEqual(["Pip", "Estella", "Satis House", "Joe", "forge"]);
  });
  it("drops pairs with a term or meaning that is too long or empty, or that say the same thing", () => {
    const bad = [{ term: "", meaning: "Nothing here" }, { term: "Joe", meaning: "Joe" }, { term: "x".repeat(40), meaning: "Too long a term" }];
    expect(tidyPairs([...PAIRS.slice(0, 3), ...bad], CHAPTER)).toBeNull();
  });
  it("needs four pairs", () => {
    expect(tidyPairs(PAIRS.slice(0, 3), CHAPTER)).toBeNull();
  });
  it("can't check the words of a Tamil chapter against English terms, so it accepts them", () => {
    expect(tidyPairs(PAIRS, ["வணக்கம் உலகம் இது ஒரு தமிழ் அத்தியாயம் ஆகும்"])).toHaveLength(5);
  });
});

describe("dealing and matching", () => {
  const pairs = PAIRS.slice(0, 4);
  const dealt = deal(pairs, () => 0.3);
  it("deals two cards for each pair, with the pair kept apart from what the reader sees", () => {
    expect(dealt.cards).toHaveLength(8);
    expect([...dealt.cards].sort()).toEqual(pairs.flatMap((p) => [p.term, p.meaning]).sort());
    expect(dealt.pairOf.filter((id) => id === 0)).toHaveLength(2);
  });
  it("matches a term with its own meaning only", () => {
    const at = (text: string) => dealt.cards.indexOf(text);
    expect(isMatch(dealt.pairOf, at("Pip"), at("The boy who tells the story"))).toBe(true);
    expect(isMatch(dealt.pairOf, at("Pip"), at("The kind blacksmith"))).toBe(false);
    expect(isMatch(dealt.pairOf, at("Pip"), at("Pip"))).toBe(false);
    expect(isMatch(dealt.pairOf, 0, 99)).toBe(false);
  });
  it("counts a game as won only when every card is matched once", () => {
    const partner = (i: number) => dealt.pairOf.findIndex((id, j) => id === dealt.pairOf[i] && j !== i);
    const all = dealt.pairOf.map((_, i) => [i, partner(i)] as [number, number]).filter(([a, b]) => a < b);
    expect(allMatched(dealt.pairOf, all)).toBe(true);
    expect(allMatched(dealt.pairOf, all.slice(1))).toBe(false);
    expect(allMatched(dealt.pairOf, [...all.slice(1), all[1]])).toBe(false);
    expect(allMatched(dealt.pairOf, [...all.slice(1), [0, 0]])).toBe(false);
  });
});

describe("guess the word puzzle", () => {
  const clues = ["It is hot and loud.", "Iron is shaped here.", "A blacksmith works in it.", "Joe's workplace, with an anvil."];
  it("keeps a word the chapter uses, with four clues that don't give it away", () => {
    expect(tidyPuzzle({ word: " Forge ", clues }, CHAPTER)).toEqual({ word: "forge", clues });
  });
  it("turns down a clue that contains the word, or the same clue twice", () => {
    expect(tidyPuzzle({ word: "forge", clues: [...clues.slice(0, 3), "It is the forge itself."] }, CHAPTER)).toBeNull();
    expect(tidyPuzzle({ word: "forge", clues: [...clues.slice(0, 3), clues[0]] }, CHAPTER)).toBeNull();
  });
  it("turns down a word that isn't plain letters, is too short or isn't in the chapter", () => {
    for (const word of ["fo rge", "joe", "forge1", "anvilmaker", "unicorn"]) expect(tidyPuzzle({ word, clues }, CHAPTER)).toBeNull();
  });
  it("needs four usable clues", () => {
    expect(tidyPuzzle({ word: "forge", clues: [...clues.slice(0, 3), "short"] }, CHAPTER)).toBeNull();
  });
  it("compares a guess without fuss over capitals or spaces", () => {
    expect(sameWord("  FORGE ", "forge")).toBe(true);
    expect(sameWord("forges", "forge")).toBe(false);
  });
});
