import type { HoneyPuzzle, ReflexPuzzle } from "./types";

const between = (min: number, max: number, random: () => number) => min + Math.floor(random() * (max - min + 1));

/** Honey drops and leaves on a fixed schedule. The reader catches 10 honey before missing 5. */
export function makeHoney(random = Math.random): { puzzle: HoneyPuzzle } {
  const win = 10, lose = 5;
  for (;;) {
    const drops = Array.from({ length: 28 }, (_, n) => ({
      leaf: random() < 0.2,
      x: between(8, 92, random),
      at: n * 700 + between(0, 150, random),
    }));
    // Enough honey that a perfect reader wins, and a few misses are survivable.
    if (drops.filter((d) => !d.leaf).length >= win + lose) return { puzzle: { drops, win, lose, fall: 2400 } };
  }
}

/** Bees and bugs in flower cells, one round after another. The reader taps 8 bees, and a bug ends the game. */
export function makeReflex(random = Math.random): { puzzle: ReflexPuzzle } {
  const win = 8;
  for (;;) {
    const rounds: ReflexPuzzle["rounds"] = [];
    for (let n = 0; n < 30; n++) {
      // A different flower each round, so there is always something new to spot.
      const cell = (rounds.at(-1)?.cell ?? 0) + between(1, 8, random);
      rounds.push({ cell: cell % 9, bee: random() < 0.75 });
    }
    if (rounds.filter((r) => r.bee).length >= win + 6) return { puzzle: { rounds, win, step: 850 } };
  }
}

/** Whether a log is something a game could have produced: whole numbers, each once, for places that exist. */
export function validLog(log: number[], total: number): boolean {
  return log.length <= total && log.every((n) => Number.isInteger(n) && n >= 0 && n < total) && new Set(log).size === log.length;
}

export interface Outcome {
  won: boolean;
  score: number;
  /** The least time in milliseconds a real game takes to reach this end. */
  needs: number;
}

/** What the reader's catches mean. Honey not caught and a leaf caught both count as a miss. */
export function honeyOutcome(puzzle: HoneyPuzzle, hits: number[]): Outcome {
  const caught = new Set(hits);
  let score = 0, missed = 0, needs = 0;
  for (const [n, drop] of puzzle.drops.entries()) {
    if (drop.leaf === caught.has(n)) missed++;
    else if (!drop.leaf) score++;
    needs = drop.at + puzzle.fall;
    if (score >= puzzle.win || missed >= puzzle.lose) break;
  }
  return { won: score >= puzzle.win, score, needs };
}

/** What the reader's taps mean. A bee tapped scores, and a bug tapped ends the game. Running out of rounds loses. */
export function reflexOutcome(puzzle: ReflexPuzzle, taps: number[]): Outcome {
  const tapped = new Set(taps);
  let score = 0;
  for (const [n, round] of puzzle.rounds.entries()) {
    if (!tapped.has(n)) continue;
    if (round.bee) score++;
    if (!round.bee || score >= puzzle.win) return { won: round.bee, score, needs: n * puzzle.step };
  }
  return { won: false, score, needs: puzzle.rounds.length * puzzle.step };
}
