import { RULES } from "@/lib/play/rules";
import type { QuestionKind, QuizQuestion } from "./types";

/** One question as the model wrote it. */
export interface RawQuestion {
  kind: QuestionKind;
  text: string;
  quote: string;
  options: string[];
  /** The position of the right option. For true or false: 0 when the statement is true, 1 when false. */
  correct: number;
}

export interface TidyQuiz {
  questions: QuizQuestion[];
  /** The right option for each question. Saved apart from the questions and never sent to the browser. */
  answers: number[];
}

const WHO_SAID = { en: "Who said this line?", ta: "இந்த வரியைச் சொன்னவர் யார்?" };
const TRUE_FALSE = { en: ["True", "False"], ta: ["உண்மை", "பொய்"] };

/** Lets a line from the book be compared with what the model quotes: same words, whatever the quote marks or spacing. */
const plain = (text: string) => text
  .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, "...")
  .replace(/\s+/g, " ").trim().toLowerCase();
const unquoted = (text: string) => text.trim().replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, "").trim();

const tamilLetters = (text: string) => text.match(/\p{Script=Tamil}/gu)?.length ?? 0;
const distinct = (options: string[]) => new Set(options.map((o) => plain(o))).size === options.length;
const between = (text: string, least: number, most: number) => text.length >= least && text.length <= most;

/** Fisher-Yates, so the right answer isn't always the model's favourite place for it. */
function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Checks one question. Returns it ready to save, or null when it can't be trusted. */
function check(raw: RawQuestion, chapter: string, language: "en" | "ta", random: () => number): { question: QuizQuestion; answer: number } | null {
  const options = raw.options.map((o) => o.trim());
  if (raw.kind === "true_false") {
    if (!between(raw.text.trim(), 10, 300) || (raw.correct !== 0 && raw.correct !== 1)) return null;
    return { question: { kind: "true_false", prompt: raw.text.trim(), quote: "", options: TRUE_FALSE[language] }, answer: raw.correct };
  }
  if (options.length < 3 || options.length > 4 || !distinct(options) || options.some((o) => !between(o, 1, 140))) return null;
  if (!Number.isInteger(raw.correct) || raw.correct < 0 || raw.correct >= options.length) return null;
  const order = shuffled(options.map((_, i) => i), random);
  const mixed = order.map((i) => options[i]);
  const answer = order.indexOf(raw.correct);

  if (raw.kind === "what_happened") {
    if (!between(raw.text.trim(), 10, 300)) return null;
    return { question: { kind: "what_happened", prompt: raw.text.trim(), quote: "", options: mixed }, answer };
  }
  // "Who said this" is only fair when the line is really in the chapter, word for word.
  const quote = unquoted(raw.quote);
  if (!between(quote, 12, 300) || !chapter.includes(plain(quote))) return null;
  if (options.some((o) => o.length > 60)) return null;
  return { question: { kind: "who_said", prompt: WHO_SAID[language], quote, options: mixed }, answer };
}

/**
 * Keeps the questions that pass every check, at most five, and none unless there are enough.
 * The wording of the quiz must be in the reader's language. The names in "who said this" can stay as written in the book.
 */
export function tidyQuestions(raw: RawQuestion[], paragraphs: string[], language: "en" | "ta", random: () => number = Math.random): TidyQuiz | null {
  const chapter = plain(paragraphs.join(" "));
  const seen = new Set<string>();
  const kept: { question: QuizQuestion; answer: number }[] = [];
  for (const item of raw) {
    if (kept.length === RULES.questionsPerQuiz) break;
    const done = check(item, chapter, language, random);
    if (!done) continue;
    const key = plain(done.question.kind === "who_said" ? done.question.quote : done.question.prompt);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(done);
  }
  if (kept.length < RULES.minQuestionsPerQuiz) return null;

  const words = kept.flatMap(({ question: q }) => (q.kind === "who_said" ? [] : [q.prompt, ...(q.kind === "true_false" ? [] : q.options)])).join("");
  if (words) {
    const tamil = tamilLetters(words);
    if (language === "ta" ? tamil < words.length * 0.3 : tamil > words.length * 0.1) return null;
  }
  return { questions: kept.map((k) => k.question), answers: kept.map((k) => k.answer) };
}
