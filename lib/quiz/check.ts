import { keywords } from "@/lib/bee/context";
import { compact } from "@/lib/books/words";
import { GAP, type Key, type Question, type QuestionType } from "./types";
import type { Language } from "@/lib/languages";

export interface RawQuestion {
  type: QuestionType;
  question: string;
  options: string[];
  answer: string;
  passage: number;
  why: string;
  /** Words copied from the passage. Asked for when the quiz and the book are in different languages. */
  proof?: string;
}
export interface Checked {
  questions: Question[];
  keys: Key[];
}

/** What true and false are called on the buttons, in that order. */
export const TRUTH: Record<Language, string[]> = { en: ["True", "False"], ta: ["சரி", "தவறு"], hi: ["सही", "गलत"], te: ["ఒప్పు", "తప్పు"], kn: ["ಸರಿ", "ತಪ್ಪು"] };
const YES = new Set(["true", "yes", "சரி", "உண்மை", "सही", "सच", "ఒప్పు", "నిజం", "ಸರಿ", "ನಿಜ"]);
const NO = new Set(["false", "no", "தவறு", "பொய்", "गलत", "ग़लत", "झूठ", "తప్పు", "అబద్ధం", "ತಪ್ಪು", "ಸುಳ್ಳು"]);
const LAZY = /\b(all|none|both|neither) (of|are|and)\b|\b[a-d] and [a-d]\b|மேற்கண்ட அனைத்தும்|மேற்கண்ட எதுவும்|(उपरोक्त|ऊपर के|ये) सभी|इनमें से कोई|उपरोक्त में से|పైవన్నీ|పైవేవీ|ఇవన్నీ|ಮೇಲಿನ ಎಲ್ಲ|ಮೇಲಿನ ಯಾವುದೂ|ಇವೆಲ್ಲವೂ/i;

const tidy = (text: string, max: number) => text.replace(/\s*\[[\d,\s]+\]/g, "").replace(/[*#`]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const tidyOption = (text: string) => tidy(text, 160).replace(/^\(?[a-dA-D1-4][.)]\s+/, "").replace(/[.।]$/, "");

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The shortest quote that proves anything, in letters. */
const MIN_PROOF = 12;

type Passage = { paragraph: number; text: string };

/**
 * The passage a question is really about, and whether that is sure. Null when none shows it.
 * A question in another language than the book shares no words with it, so there the quote decides, even when the number beside it is wrong.
 * When such a quote isn't in the book, often because it was translated too, the question isn't sure, and Prism has to agree with it.
 * Otherwise the question and its passage share at least one telling word.
 */
function groundedIn(raw: RawQuestion, passages: Map<number, Passage>): { passage: Passage; sure: boolean } | null {
  const named = passages.get(raw.passage);
  const quotes = (raw.proof ?? "").split(/\.{3}|…/).map(compact).filter((quote) => quote.length >= MIN_PROOF);
  const holds = (p: Passage | undefined) => Boolean(p && quotes.some((quote) => compact(p.text).includes(quote)));
  const quoted = holds(named) ? named : [...passages.values()].find(holds);
  if (quoted) return { passage: quoted, sure: true };
  if (!named) return null;
  const text = named.text.normalize("NFC").toLowerCase();
  if (keywords(`${raw.answer} ${raw.question} ${raw.why}`).some((word) => text.includes(word))) return { passage: named, sure: true };
  return raw.proof === undefined ? null : { passage: named, sure: false };
}

/** Checks one question a model wrote. Anything doubtful is dropped, because a wrong mark costs a life. `dropped` hears why. */
export function checkQuestion(raw: RawQuestion, passages: Map<number, Passage>, language: Language, random = Math.random, dropped: string[] = []): Good | null {
  const drop = (reason: string) => {
    dropped.push(reason);
    return null;
  };
  const found = groundedIn(raw, passages);
  const question = tidy(raw.question, 300).replace(/_{2,}|\.{4,}|…{2,}/g, GAP);
  const why = tidy(raw.why, 500);
  if (!found) return drop("passage");
  if (question.length < 8 || !why) return drop("empty");
  const { passage, sure } = found;
  const key = (answer: number): Key => ({ answer, why, paragraph: passage.paragraph });

  if (raw.type === "truth") {
    const said = raw.answer.trim().toLowerCase().normalize("NFC").replace(/[.!।]$/, "");
    if (!YES.has(said) && !NO.has(said)) return drop("truth");
    return { question: { type: "truth", question, options: TRUTH[language] }, key: key(YES.has(said) ? 0 : 1), sure };
  }

  const options = raw.options.map(tidyOption).filter(Boolean);
  const names = options.map(compact);
  const right = names.indexOf(compact(tidyOption(raw.answer)));
  if (right < 0) return drop("answer");
  if (options.length < 3 || options.length > 4 || new Set(names).size !== names.length || names.includes("") || options.some((o) => LAZY.test(o))) return drop("options");
  const answer = options[right];

  const gaps = question.split(GAP).length - 1;
  if (raw.type === "blank") {
    // The missing words must be in the book, so there is one answer the reader could have read.
    if (gaps !== 1 || !compact(passage.text).includes(names[right])) return drop("gap");
    if (options.some((o, i) => i !== right && compact(question).includes(names[i]) && o.length > 3)) return drop("gap");
  } else if (gaps > 0) return drop("gap");
  if (answer.length > 3 && compact(question).includes(names[right])) return drop("given away");

  const mixed = shuffled(options, random);
  return { question: { type: raw.type, question, options: mixed }, key: key(mixed.indexOf(answer)), sure };
}

const ORDER: QuestionType[] = ["choice", "blank", "truth", "choice", "choice", "blank", "truth"];
export const MIN_QUESTIONS = 3;
const MAX_QUESTIONS = 5;

/** `sure` is false when only Prism can say whether the chapter shows it. */
export type Good = { question: Question; key: Key; sure: boolean };

/** The questions that pass every check, without repeats. */
export function goodQuestions(raw: RawQuestion[], passages: Map<number, Passage>, language: Language, random = Math.random, dropped: string[] = []): Good[] {
  const seen = new Set<string>();
  return raw.flatMap((q) => {
    const checked = checkQuestion(q, passages, language, random, dropped);
    if (!checked || seen.has(compact(checked.question.question))) return [];
    seen.add(compact(checked.question.question));
    return [checked];
  });
}

/** Picks up to five questions of mixed types. Null when there are too few. */
export function pickQuiz(good: Good[]): Checked | null {
  const picked: Good[] = [];
  for (const type of ORDER) {
    const next = good.find((q) => q.question.type === type && !picked.includes(q));
    if (next && picked.length < MAX_QUESTIONS) picked.push(next);
  }
  for (const q of good) if (picked.length < MAX_QUESTIONS && !picked.includes(q) && q.question.type !== "truth") picked.push(q);
  if (picked.length < MIN_QUESTIONS) return null;
  return { questions: picked.map((q) => q.question), keys: picked.map((q) => q.key) };
}

export const checkQuiz = (...from: Parameters<typeof goodQuestions>): Checked | null => pickQuiz(goodQuestions(...from));

/** An extra option for Prism, for a question that no single option answers. */
const UNSURE = "unsure";

/** Asks which option is right, without saying which one we think it is. */
export function askWhich({ question, options }: Question): { type: "choice"; instructions: Record<string, string>; criteria: Record<string, string> } {
  return {
    type: "choice",
    instructions: { task: "Which option answers this quiz question correctly, going only by the chapter?", question },
    criteria: { ...Object.fromEntries(options.map((option, i) => [`option_${i + 1}`, option])), [UNSURE]: "The chapter doesn't say, or more than one option is right" },
  };
}

/** Whether Prism would give the same answer as our key. No answer from Prism counts as yes. */
export function agrees(key: Key, chances: Record<string, number> | undefined): boolean {
  if (!chances) return true;
  const likeliest = Object.entries(chances).sort((a, b) => b[1] - a[1])[0]?.[0];
  return likeliest === `option_${key.answer + 1}`;
}
