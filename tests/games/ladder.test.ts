import english from "an-array-of-english-words";
import { describe, expect, it } from "vitest";
import { checkLadder, isStep, LADDER_LONGEST, LADDER_STEPS, makeLadder, neighbours } from "@/lib/games/ladder";

const REAL = new Set(english.filter((w) => /^[a-z]{4}$/.test(w)));
const WORDS = new Set(["cold", "cord", "card", "ward", "warm", "word", "wore", "core", "corm", "worm", "bold", "bolt", "boat", "coat", "cost", "cast", "case"]);

/** A small, repeatable "random". */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe("ladder steps", () => {
  it("finds the words one letter away", () => {
    expect(neighbours("cold", WORDS).sort()).toEqual(["bold", "cord"]);
  });
  it("accepts a real word one letter away, and nothing else", () => {
    expect(isStep("cold", "cord", WORDS)).toBe(true);
    expect(isStep("cold", "card", WORDS)).toBe(false); // two letters
    expect(isStep("cold", "cold", WORDS)).toBe(false); // none
    expect(isStep("cold", "colt", WORDS)).toBe(false); // not in the list
    expect(isStep("cold", "col", WORDS)).toBe(false); // another length
    expect(isStep("colt", "cold", WORDS)).toBe(false); // a start that isn't in the list
  });
});

describe("whole ladders", () => {
  const path = ["cold", "cord", "card", "ward", "warm"];
  it("accepts a ladder where every step is real", () => {
    expect(checkLadder(path, "cold", "warm", WORDS)).toEqual({ ok: true });
  });
  it("turns down a ladder that starts or ends on the wrong word", () => {
    expect(checkLadder(path, "bold", "warm", WORDS).ok).toBe(false);
    expect(checkLadder(path, "cold", "worm", WORDS).ok).toBe(false);
    expect(checkLadder([], "cold", "warm", WORDS).ok).toBe(false);
  });
  it("turns down a jump, a word that isn't real and a repeated word", () => {
    expect(checkLadder(["cold", "card", "ward", "warm"], "cold", "warm", WORDS).ok).toBe(false);
    expect(checkLadder(["cold", "cord", "cars", "ward", "warm"], "cold", "warm", WORDS).ok).toBe(false);
    expect(checkLadder(["cold", "cord", "cold", "cord", "card", "ward", "warm"], "cold", "warm", WORDS).ok).toBe(false);
  });
  it("turns down a ladder that is too long", () => {
    const long = Array.from({ length: LADDER_LONGEST + 1 }, (_, i) => `w${i}`);
    expect(checkLadder(long, long[0], long[long.length - 1], WORDS).ok).toBe(false);
  });
});

describe("making a ladder", () => {
  const seeds = ["cold", "warm", "door", "ship", "time", "lamp", "book", "road", "bell", "hand"];
  it("gives words that can be joined in three to five steps, and a ladder of that size really exists", () => {
    for (const seed of [1, 7, 42]) {
      const made = makeLadder(REAL, seeds, seeded(seed));
      expect(made).not.toBeNull();
      const { start, end, steps } = made!;
      expect(REAL.has(start) && REAL.has(end)).toBe(true);
      expect(steps).toBeGreaterThanOrEqual(LADDER_STEPS.least);
      expect(steps).toBeLessThanOrEqual(LADDER_STEPS.most);
      const seen = new Set([start]);
      let frontier = [start];
      for (let i = 0; i < steps; i++) {
        frontier = frontier.flatMap((w) => neighbours(w, REAL)).filter((w) => !seen.has(w) && (seen.add(w), true));
      }
      expect(frontier).toContain(end);
    }
  });
  it("starts from a word in the book when there are enough of them", () => {
    expect(seeds).toContain(makeLadder(REAL, seeds, seeded(3))!.start);
  });
  it("still makes one when the book has no usable words", () => {
    expect(makeLadder(REAL, [], seeded(5))).not.toBeNull();
  });
  it("gives nothing when the words can't make one", () => {
    expect(makeLadder(new Set(["cold", "warm"]), [], seeded(1))).toBeNull();
  });
});
