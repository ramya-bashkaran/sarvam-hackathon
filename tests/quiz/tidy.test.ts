// @vitest-environment node
import { describe, expect, it } from "vitest";
import { tidyQuestions, type RawQuestion } from "@/lib/quiz/tidy";

const chapter = [
  "The tortoise looked at the hare and said, “Slow and steady wins the race, my friend.”",
  "The hare laughed. “You cannot possibly beat me,” he said, and lay down in the sun.",
];
const first = () => 0;
const what = (text: string, options = ["A", "B", "C"], correct = 0): RawQuestion => ({ kind: "what_happened", text, quote: "", options, correct });
const who = (quote: string, options = ["The tortoise", "The hare", "The crow"], correct = 0): RawQuestion => ({ kind: "who_said", text: "", quote, options, correct });
const tf = (text: string, correct = 0): RawQuestion => ({ kind: "true_false", text, quote: "", options: [], correct });
const good = [
  what("What did the hare do after he laughed?", ["He lay down in the sun", "He ran home", "He ate lunch"], 0),
  who("Slow and steady wins the race, my friend.", ["The tortoise", "The hare", "The crow"], 0),
  tf("The hare thought the tortoise could not beat him.", 0),
];

describe("checking the questions a model wrote", () => {
  it("keeps good questions, with the answers kept apart from the questions", () => {
    const quiz = tidyQuestions(good, chapter, "en", first)!;
    expect(quiz.questions).toHaveLength(3);
    expect(quiz.answers).toHaveLength(3);
    expect(JSON.stringify(quiz.questions)).not.toMatch(/correct|answer/i);
  });
  it("keeps track of the right option when it moves the options around", () => {
    const quiz = tidyQuestions(good, chapter, "en", () => 0.99)!;
    quiz.questions.forEach((q, i) => {
      if (q.kind === "what_happened") expect(q.options[quiz.answers[i]]).toBe("He lay down in the sun");
      if (q.kind === "who_said") expect(q.options[quiz.answers[i]]).toBe("The tortoise");
    });
  });
  it("writes true or false and the question for a quote itself, in the reader's language", () => {
    const quiz = tidyQuestions(good, chapter, "en", first)!;
    expect(quiz.questions[1]).toMatchObject({ kind: "who_said", prompt: "Who said this line?", quote: "Slow and steady wins the race, my friend." });
    expect(quiz.questions[2].options).toEqual(["True", "False"]);
    expect(quiz.answers[2]).toBe(0);
  });
  it("only asks who said a line that is in the chapter, word for word", () => {
    const made = tidyQuestions([...good, who("Fast and furious wins the race, my friend.")], chapter, "en", first)!;
    expect(made.questions.filter((q) => q.kind === "who_said")).toHaveLength(1);
    expect(tidyQuestions([...good.slice(0, 2).filter((q) => q.kind !== "who_said"), tf("The hare was kind to the tortoise.", 1), who("A line from another book entirely.")], chapter, "en", first)).toBeNull();
  });
  it("accepts a quote in curly or straight marks, and in other spacing", () => {
    const quiz = tidyQuestions([good[0], good[2], who("“You cannot  possibly beat me,”", ["The hare", "The tortoise", "The crow"])], chapter, "en", first);
    expect(quiz?.questions[2].quote).toBe("You cannot  possibly beat me,");
  });
  it("drops questions whose answer isn't one of the options, or whose options repeat", () => {
    const bad = [what("Which came first in the story?", ["One", "Two", "Three"], 3), what("What did the hare say to him?", ["One", "one", "Three"]), what("Who won the race in the end?", ["A", "B"])];
    expect(tidyQuestions([...bad, ...good.slice(0, 2)], chapter, "en", first)).toBeNull();
    expect(tidyQuestions([...bad, ...good], chapter, "en", first)?.questions).toHaveLength(3);
  });
  it("needs a true or false answer of 0 or 1", () => {
    expect(tidyQuestions([...good.slice(0, 2), tf("The hare was very kind indeed.", 2)], chapter, "en", first)).toBeNull();
  });
  it("keeps five questions at most, and none that repeat", () => {
    const many = [...good, what("What did the hare do next, in the sun?", ["Slept", "Ran", "Sang"]), what("What did the tortoise say to him?", ["Slow wins", "Fast wins", "Nothing"]), what("What did the hare do at the end?", ["X", "Y", "Z"])];
    expect(tidyQuestions(many, chapter, "en", first)?.questions).toHaveLength(5);
    expect(tidyQuestions([good[0], good[0], good[0], good[0]], chapter, "en", first)).toBeNull();
  });
  it("gives nothing when fewer than three questions are usable", () => {
    expect(tidyQuestions(good.slice(0, 2), chapter, "en", first)).toBeNull();
    expect(tidyQuestions([], chapter, "en", first)).toBeNull();
  });
  it("turns down a quiz in the wrong language", () => {
    const tamil = [
      what("முயல் சிரித்த பிறகு என்ன செய்தது?", ["வெயிலில் படுத்தது", "வீட்டுக்கு ஓடியது", "சாப்பிட்டது"]),
      tf("முயல் ஆமையை வெல்ல முடியாது என்று நினைத்தது.", 0),
      what("ஆமை முயலிடம் என்ன சொன்னது?", ["மெதுவாக நிலையாக", "வேகமாக", "எதுவும் இல்லை"]),
    ];
    expect(tidyQuestions(tamil, chapter, "ta", first)?.questions[1].options).toEqual(["உண்மை", "பொய்"]);
    expect(tidyQuestions(tamil, chapter, "en", first)).toBeNull();
    expect(tidyQuestions(good, chapter, "ta", first)).toBeNull();
  });
});
