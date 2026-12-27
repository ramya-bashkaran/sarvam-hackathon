import { describe, expect, it } from "vitest";
import list from "@/lib/games/builder-words.json";
import { cluesFor, equationProblem, fits, makeBuilder, makeEquation, makeNumber } from "@/lib/games/numbers";

describe("Guess the Number", () => {
  it("gives only true clues", () => {
    for (let n = 1; n <= 500; n++) {
      const [first, second] = cluesFor(n);
      const by = /divided by (\d+)/.exec(first);
      if (by) expect(n % Number(by[1])).toBe(0);
      else expect(first).toBe(n % 2 ? "It's an odd number." : "It's an even number.");
      const sum = /add up to (\d+)/.exec(second);
      if (sum) expect([...String(n)].reduce((a, c) => a + Number(c), 0)).toBe(Number(sum[1]));
      else expect(n).toBeLessThan(10);
    }
  });
  it("can always be found by halving the range", () => {
    for (const hard of [false, true]) {
      const { puzzle } = makeNumber(hard);
      expect(2 ** puzzle.tries).toBeGreaterThan(hard ? 250 : puzzle.max);
    }
    expect(makeNumber(false, () => 0).key.number).toBe(1);
    expect(makeNumber(false, () => 0.9999).key.number).toBe(100);
  });
});

describe("Guess the Equation", () => {
  it("explains what is wrong", () => {
    expect(equationProblem("12+5=17", 7)).toBe("");
    expect(equationProblem("9×12=108", 8)).toBe("");
    expect(equationProblem("12+5=1", 7)).toMatch(/all 7/);
    expect(equationProblem("12+5=18", 7)).toMatch(/isn't 18/);
    expect(equationProblem("1+2+3=6", 7)).toBe("");
    expect(equationProblem("6×2-4=8", 7)).toBe("");
    expect(equationProblem("2+3×4=14", 8)).toBe("");
    expect(equationProblem("6×2-4=9", 7)).toMatch(/isn't 9/);
    expect(equationProblem("12=5+17", 7)).toMatch(/Write it like/);
    expect(equationProblem("02+5=07", 7)).toMatch(/start with 0/);
  });
  it("only makes true equations that fill the row, both ways round", () => {
    const signs = new Set<string>();
    for (let n = 0; n < 400; n++) {
      const { puzzle, key } = makeEquation(n % 2 === 0);
      key.forEach((text) => expect(equationProblem(text, puzzle.size)).toBe(""));
      signs.add(/[+×-]/.exec(key[0])![0]);
    }
    expect(signs.size).toBe(3);
    expect(makeEquation(false, () => 0).key[0]).toBe("12+5=17");
  });
});

describe("Word Builder", () => {
  const words = { common: list.common.split(" "), rest: list.rest.split(" ") };
  it("uses each letter once", () => {
    expect(fits("tree", [..."trees"])).toBe(true);
    expect(fits("tree", [..."tres"])).toBe(false);
  });
  it("always hides plenty of everyday words", () => {
    const everyday = new Set(words.common);
    for (let n = 0; n < 40; n++) {
      const { puzzle, key } = makeBuilder(words, n % 2 === 0);
      expect(key.filter((w) => everyday.has(w)).length).toBeGreaterThanOrEqual(puzzle.need * 2);
      expect(new Set(key).size).toBe(key.length);
      key.forEach((w) => expect(w.length >= 3 && fits(w, puzzle.letters)).toBe(true));
    }
  });
});
