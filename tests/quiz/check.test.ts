import { describe, expect, it } from "vitest";
import { checkQuestion, checkQuiz, type RawQuestion } from "@/lib/quiz/check";
import { nextDifficulty } from "@/lib/quiz/types";

const passages = new Map([
  [1, { paragraph: 0, text: "Mira hid the brass key under the lighthouse stairs before the storm." }],
  [2, { paragraph: 7, text: "The keeper forgave her, because the lamp had never gone out." }],
  [3, { paragraph: 9, text: "அரவிந்த் தன் தாத்தாவின் குடையை ஆற்றங்கரையில் மறந்துவிட்டான்." }],
]);
const choice: RawQuestion = { type: "choice", question: "Where did Mira hide the key?", options: ["Under the stairs", "In a boat", "In the lamp", "At school"], answer: "Under the stairs", passage: 1, why: "She hid it before the storm came." };
const blank: RawQuestion = { type: "blank", question: "Mira hid the brass ___ under the lighthouse stairs.", options: ["key", "coin", "ring", "bell"], answer: "key", passage: 1, why: "It was a brass key." };
const truth: RawQuestion = { type: "truth", question: "The keeper forgave Mira.", options: [], answer: "True", passage: 2, why: "The lamp had never gone out." };
const check = (raw: RawQuestion, language: "en" | "ta" = "en") => checkQuestion(raw, passages, language);

describe("Checking quiz questions", () => {
  it("keeps the answer apart from the question, wherever the options land", () => {
    const { question, key } = check(choice)!;
    expect(question.options[key.answer]).toBe("Under the stairs");
    expect(key.paragraph).toBe(0);
    expect(Object.keys(question)).toEqual(["type", "question", "options"]);
  });
  it("accepts numbered options and an answer with a full stop", () => {
    const { question, key } = check({ ...choice, options: ["A) Under the stairs.", "B) In a boat", "C) In the lamp"], answer: "Under the stairs" })!;
    expect(question.options[key.answer]).toBe("Under the stairs");
  });
  it.each<[string, Partial<RawQuestion>]>([
    ["points to a passage that isn't there", { passage: 40 }],
    ["has an answer that isn't an option", { answer: "In the sea" }],
    ["has the same option twice", { options: ["Under the stairs", "under the stairs!", "In a boat"] }],
    ["has too few options", { options: ["Under the stairs", "In a boat"] }],
    ["offers all of the above", { options: ["Under the stairs", "In a boat", "All of the above"] }],
    ["gives the answer away", { question: "Under the stairs is where Mira hid what?" }],
    ["has nothing to do with its passage", { question: "Which planet spins slowest?", answer: "Venus", options: ["Venus", "Mars", "Earth"], why: "Astronomers measured it." }],
    ["has no reason", { why: " " }],
  ])("drops a question that %s", (_, change) => expect(check({ ...choice, ...change })).toBeNull());

  it("fills gaps only with words from the book, and only one gap", () => {
    expect(check(blank)!.question.question).toBe("Mira hid the brass ____ under the lighthouse stairs.");
    expect(check({ ...blank, answer: "coin" })).toBeNull();
    expect(check({ ...blank, question: "Mira hid the ___ key under the ___ stairs." })).toBeNull();
    expect(check({ ...blank, question: "Mira hid the brass key somewhere." })).toBeNull();
  });
  it("reads true and false in both languages", () => {
    expect(check(truth)).toMatchObject({ question: { options: ["True", "False"] }, key: { answer: 0, paragraph: 7 } });
    const tamil = { ...truth, question: "அரவிந்த் குடையை மறந்துவிட்டான்.", answer: "சரி", passage: 3, why: "அவன் குடையை ஆற்றங்கரையில் விட்டான்." };
    expect(check(tamil, "ta")).toMatchObject({ question: { options: ["சரி", "தவறு"] }, key: { answer: 0 } });
    expect(check({ ...truth, answer: "Maybe" })).toBeNull();
  });
  it("takes a Tamil question about an English passage only with a quote that is really there", () => {
    const tamil: RawQuestion = { type: "choice", question: "மீரா சாவியை எங்கே ஒளித்து வைத்தாள்?", options: ["படிக்கட்டின் கீழே", "படகில்", "விளக்கில்", "பள்ளியில்"], answer: "படிக்கட்டின் கீழே", passage: 1, why: "புயலுக்கு முன் அவள் அதை அங்கே வைத்தாள்." };
    expect(check(tamil, "ta")).toBeNull();
    expect(check({ ...tamil, proof: "hid the brass key under the lighthouse stairs" }, "ta")).toMatchObject({ question: { type: "choice" }, key: { paragraph: 0 } });
    expect(check({ ...tamil, proof: "“Hid the brass key, under the lighthouse stairs…”" }, "ta")).not.toBeNull();
    expect(check({ ...tamil, proof: "hid the brass key under the lighthouse stairs" }, "ta")).toMatchObject({ sure: true });
    // The quote is right and the number beside it is wrong.
    for (const passage of [2, 40]) expect(check({ ...tamil, passage, proof: "hid the brass key under the lighthouse stairs" }, "ta")).toMatchObject({ key: { paragraph: 0 }, sure: true });
  });
  it("isn't sure of a question whose quote isn't in the book", () => {
    const telugu: RawQuestion = { type: "choice", question: "మీరా తాళం చెవిని ఎక్కడ దాచింది?", options: ["మెట్ల కింద", "పడవలో", "దీపంలో"], answer: "మెట్ల కింద", passage: 1, why: "తుఫానుకు ముందు అక్కడ పెట్టింది.", proof: "" };
    for (const proof of ["she threw the key into the sea", "the key", "దీపస్తంభం మెట్ల కింద ఇత్తడి తాళం దాచింది"]) {
      expect(checkQuestion({ ...telugu, proof }, passages, "te")).toMatchObject({ key: { paragraph: 0 }, sure: false });
    }
    const dropped: string[] = [];
    expect(checkQuestion({ ...telugu, passage: 40 }, passages, "te", Math.random, dropped)).toBeNull();
    expect(checkQuestion({ ...telugu, answer: "ఇంట్లో" }, passages, "te", Math.random, dropped)).toBeNull();
    expect(dropped).toEqual(["passage", "answer"]);
  });
  it("mixes the types, drops repeats and stops at five", () => {
    const more = ["storm", "lighthouse", "stairs"].map((w): RawQuestion => ({ ...choice, question: `What does the ${w} mean to Mira?`, answer: "Safety", options: ["Safety", "Danger", "Money"] }));
    const quiz = checkQuiz([choice, choice, ...more, blank, truth], passages, "en")!;
    expect(quiz.questions.map((q) => q.type).sort()).toEqual(["blank", "choice", "choice", "choice", "truth"]);
    expect(quiz.keys).toHaveLength(5);
    expect(checkQuiz([choice, truth], passages, "en")).toBeNull();
  });
});

describe("How hard the next quiz is", () => {
  it("follows the reader's level, then their scores", () => {
    expect([nextDifficulty("beginner", []), nextDifficulty("experienced", [])]).toEqual([1, 2]);
    expect(nextDifficulty("beginner", [{ difficulty: 1, share: 1 }])).toBe(2);
    expect(nextDifficulty("beginner", [{ difficulty: 2, share: 0.6 }, { difficulty: 1, share: 0.8 }])).toBe(2);
    expect(nextDifficulty("experienced", [{ difficulty: 2, share: 0.2 }])).toBe(1);
    expect([nextDifficulty("experienced", [{ difficulty: 3, share: 1 }]), nextDifficulty("beginner", [{ difficulty: 1, share: 0 }])]).toEqual([3, 1]);
  });
});
