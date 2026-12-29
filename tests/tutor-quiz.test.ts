// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { checkTutorQuiz, quizAsText } from "@/lib/tutor/quiz";

vi.mock("server-only", () => ({}));

const good = { question: "What carries heat in the sea?", options: ["A) Currents", "B) Fish", "C) Sand", "D) Moonlight"], answer: "Currents", explanation: "Water moves, and takes heat along." };

describe("Professor Bee's questions", () => {
  it("mixes the options, and still knows the right one", () => {
    let n = 0;
    const quiz = checkTutorQuiz(good, "en", () => [0.9, 0.1, 0.5, 0.3][n++])!;
    expect(quiz.options).toEqual(["Fish", "Moonlight", "Sand", "Currents"]);
    expect(quiz.correctIndex).toBe(3);
    expect(quizAsText(quiz, "en")).toContain("D. Currents\n\nAnswer: D. Water moves");
  });
  it.each([
    ["two options are the same", { options: ["Currents", "currents", "Sand", "Moonlight"] }],
    ["there are only three", { options: ["Currents", "Fish", "Sand"] }],
    ["the answer isn't an option", { answer: "Wind" }],
    ["an option covers the others", { options: ["Currents", "Fish", "Sand", "All of the above"] }],
    ["there is no reason", { explanation: " " }],
    ["it is in the wrong language", { question: "கடலில் வெப்பத்தைச் சுமப்பது எது?" }],
  ])("turns one down when %s", (_, change) => expect(checkTutorQuiz({ ...good, ...change }, "en")).toBeNull());
});
