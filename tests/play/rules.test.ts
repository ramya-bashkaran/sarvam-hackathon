// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assessmentXp, canTakeQuiz, formatCountdown, gateFor, improvement, quizXp, RULES, scoreQuiz, secondsLeft } from "@/lib/play/rules";

describe("scoring a quiz", () => {
  it("counts three or more wrong answers as a low score", () => {
    expect(scoreQuiz(5, 5)).toEqual({ correct: 5, wrong: 0, total: 5, low: false });
    expect(scoreQuiz(3, 5).low).toBe(false);
    expect(scoreQuiz(2, 5)).toEqual({ correct: 2, wrong: 3, total: 5, low: true });
    expect(scoreQuiz(0, 5).low).toBe(true);
  });
  it("never counts more right than there are questions, or fewer than none", () => {
    expect(scoreQuiz(9, 5).correct).toBe(5);
    expect(scoreQuiz(-2, 5).correct).toBe(0);
  });
  it("gives full XP for a good score and half for a low one", () => {
    expect(quizXp(scoreQuiz(5, 5))).toBe(50);
    expect(quizXp(scoreQuiz(3, 5))).toBe(30);
    expect(quizXp(scoreQuiz(2, 5))).toBe(10);
    expect(quizXp(scoreQuiz(1, 5))).toBe(5);
    expect(quizXp(scoreQuiz(0, 5))).toBe(0);
  });
  it("lets a retake add only what is new", () => {
    expect(improvement(10, 30)).toBe(20);
    expect(improvement(30, 10)).toBe(0);
    expect(assessmentXp(7, 5)).toBe(2 * RULES.assessmentXpPerCorrect);
    expect(assessmentXp(4, 5)).toBe(0);
  });
});

describe("the lock", () => {
  const locked = { locked: true, lockedBook: "book", lockedChapter: 2 };
  it("counts down to zero and never below", () => {
    expect(secondsLeft(null, 1000)).toBe(0);
    expect(secondsLeft(31_000, 1000)).toBe(30);
    expect(secondsLeft(1500, 1000)).toBe(1);
    expect(secondsLeft(500, 1000)).toBe(0);
  });
  it("shows minutes and seconds", () => {
    expect(formatCountdown(1800)).toBe("30:00");
    expect(formatCountdown(65)).toBe("1:05");
    expect(formatCountdown(0.2)).toBe("0:01");
    expect(formatCountdown(-4)).toBe("0:00");
  });
  it("lets a reader who isn't locked go anywhere", () => {
    expect(gateFor({ locked: false, lockedBook: null, lockedChapter: null }, { bookId: "other", chapter: 9 })).toEqual({ open: true });
  });
  it("keeps the reader in the chapter where the lock began", () => {
    expect(gateFor(locked, { bookId: "book", chapter: 2 })).toEqual({ open: true });
    expect(gateFor(locked, { bookId: "book", chapter: 3 })).toEqual({ open: false, reason: "locked" });
    expect(gateFor(locked, { bookId: "book", chapter: 1 })).toEqual({ open: false, reason: "locked" });
    expect(gateFor(locked, { bookId: "other", chapter: 2 })).toEqual({ open: false, reason: "locked" });
  });
  it("shuts every chapter once the book the lock began in is gone", () => {
    expect(gateFor({ locked: true, lockedBook: null, lockedChapter: 2 }, { bookId: "book", chapter: 2 }).open).toBe(false);
  });
  it("offers no quiz while locked", () => {
    expect(canTakeQuiz({ locked: true })).toBe(false);
    expect(canTakeQuiz({ locked: false })).toBe(true);
  });
});
