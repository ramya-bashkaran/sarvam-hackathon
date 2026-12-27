import { describe, expect, it } from "vitest";
import { honeyOutcome, makeHoney, makeReflex, reflexOutcome, validLog } from "@/lib/games/arcade";

describe("Catch the Honey", () => {
  it("always makes a schedule that can be won, and survived with a few misses", () => {
    for (let n = 0; n < 200; n++) {
      const { puzzle } = makeHoney();
      const honey = puzzle.drops.flatMap((d, i) => (d.leaf ? [] : [i]));
      expect(honey.length).toBeGreaterThanOrEqual(puzzle.win + puzzle.lose);
      expect(puzzle.drops.every((d) => d.x >= 8 && d.x <= 92)).toBe(true);
      expect(puzzle.drops.every((d, i) => i === 0 || d.at > puzzle.drops[i - 1].at)).toBe(true);
      expect(honeyOutcome(puzzle, honey).won).toBe(true);
    }
  });
  it("wins after 10 honey, and loses after 5 misses", () => {
    const { puzzle } = makeHoney();
    const honey = puzzle.drops.flatMap((d, i) => (d.leaf ? [] : [i]));
    expect(honeyOutcome(puzzle, honey)).toMatchObject({ won: true, score: puzzle.win });
    expect(honeyOutcome(puzzle, []).won).toBe(false);
    const leaves = puzzle.drops.flatMap((d, i) => (d.leaf ? [i] : []));
    expect(honeyOutcome(puzzle, leaves).won).toBe(false);
  });
  it("counts a caught leaf as a miss, and a leaf left alone as nothing", () => {
    const puzzle = {
      win: 1,
      lose: 1,
      fall: 1000,
      drops: [
        { leaf: true, x: 20, at: 0 },
        { leaf: false, x: 50, at: 500 },
      ],
    };
    expect(honeyOutcome(puzzle, [1])).toMatchObject({ won: true, needs: 1500 });
    expect(honeyOutcome(puzzle, [0, 1])).toMatchObject({ won: false, needs: 1000 });
  });
});

describe("Bee Reflex", () => {
  it("always makes 30 rounds with enough bees and a new flower each time", () => {
    for (let n = 0; n < 200; n++) {
      const { puzzle } = makeReflex();
      expect(puzzle.rounds).toHaveLength(30);
      expect(puzzle.rounds.filter((r) => r.bee).length).toBeGreaterThanOrEqual(puzzle.win + 6);
      expect(puzzle.rounds.every((r, i) => r.cell >= 0 && r.cell <= 8 && (i === 0 || r.cell !== puzzle.rounds[i - 1].cell))).toBe(true);
    }
  });
  it("wins on the eighth bee", () => {
    const { puzzle } = makeReflex();
    const bees = puzzle.rounds.flatMap((r, i) => (r.bee ? [i] : []));
    expect(reflexOutcome(puzzle, bees)).toMatchObject({ won: true, score: puzzle.win, needs: bees[puzzle.win - 1] * puzzle.step });
  });
  it("loses on a bug, and when the rounds run out", () => {
    const puzzle = {
      win: 2,
      step: 1000,
      rounds: [
        { cell: 0, bee: true },
        { cell: 4, bee: false },
        { cell: 2, bee: true },
      ],
    };
    expect(reflexOutcome(puzzle, [0, 1, 2])).toMatchObject({ won: false, score: 1, needs: 1000 });
    expect(reflexOutcome(puzzle, [0, 2])).toMatchObject({ won: true, needs: 2000 });
    expect(reflexOutcome(puzzle, [0])).toMatchObject({ won: false, score: 1, needs: 3000 });
    expect(reflexOutcome(puzzle, [])).toMatchObject({ won: false, score: 0, needs: 3000 });
  });
});

describe("game logs", () => {
  it("only accepts places that exist, each once", () => {
    expect(validLog([0, 2, 5], 6)).toBe(true);
    expect(validLog([], 6)).toBe(true);
    expect(validLog([6], 6)).toBe(false);
    expect(validLog([-1], 6)).toBe(false);
    expect(validLog([1, 1], 6)).toBe(false);
    expect(validLog([0.5], 6)).toBe(false);
    expect(validLog([0, 1, 2], 2)).toBe(false);
  });
});
