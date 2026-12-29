import "server-only";
import { z } from "zod";
import { chatJson, type ChatMessage } from "@/lib/sarvam/client";
import type { TutorLanguage, TutorQuizQuestion } from "./types";
import { ABOUT, lettersOf } from "@/lib/languages";

const OPTIONS = 4;
const RIGHT: Record<TutorLanguage, string> = { en: "Answer", ta: "சரியான விடை", hi: "सही जवाब", te: "సరైన సమాధానం", kn: "ಸರಿಯಾದ ಉತ್ತರ" };
const answer = z.object({ question: z.string(), options: z.array(z.string()), answer: z.string(), explanation: z.string() });

const tidy = (text: string, max: number) => text.replace(/[*#_`]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
/** Without a letter or number in front, such as "A)" or "2.". */
const option = (text: string) => tidy(text, 200).replace(/^(?:\(?[A-Da-d1-4][).:]\s+)/, "");
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

/** Turns what the model wrote into a question, or null when it can't be used: it needs four different options, and exactly one of them is the answer. */
export function checkTutorQuiz(raw: z.infer<typeof answer>, language: TutorLanguage, random = Math.random): TutorQuizQuestion | null {
  const question = tidy(raw.question, 400);
  const options = raw.options.map(option).filter(Boolean);
  const right = option(raw.answer);
  const explanation = tidy(raw.explanation, 600);
  if (question.length < 8 || !explanation || options.length !== OPTIONS) return null;
  if (new Set(options.map((o) => o.toLocaleLowerCase())).size !== OPTIONS || !options.some((o) => same(o, right))) return null;
  // "All of these" stops making sense once the options are mixed.
  if (options.some((o) => /^(all|none|both) of (the|these)|^(மேற்கண்ட|இவை) (அனைத்தும்|எல்லாம்|எதுவும்)|^(उपरोक्त|ऊपर के|ये) सभी|^इनमें से कोई|^పైవన్నీ|^పైవేవీ|^ఇవన్నీ|^ಮೇಲಿನ (ಎಲ್ಲ|ಯಾವುದೂ)|^ಇವೆಲ್ಲವೂ/i.test(o))) return null;
  if (lettersOf(question) !== language) return null;
  // The model likes to put the right answer first.
  const mixed = options.map((o) => ({ o, at: random() })).sort((a, b) => a.at - b.at).map(({ o }) => o);
  return { question, options: mixed, correctIndex: mixed.findIndex((o) => same(o, right)), explanation };
}

/** One question about what the lesson has covered, to answer with a tap. `messages` is the lesson as Professor Bee sees it, so it knows only the chapters the reader has reached. */
export async function writeTutorQuiz(messages: ChatMessage[], language: TutorLanguage, signal?: AbortSignal): Promise<TutorQuizQuestion> {
  const raw = await chatJson(
    {
      model: "sarvam-105b",
      maxTokens: language !== "en" ? 1500 : 700,
      temperature: 0.5,
      signal,
      messages: [...messages.slice(0, -1), {
        role: "user",
        content: [
          "Write one multiple-choice question that checks whether I understood the main idea of this lesson so far, or of the subject if the lesson has only just begun. Reply only with the JSON asked for.",
          "question: one clear question. Don't ask one you asked before in this lesson.",
          `options: exactly ${OPTIONS} short, different answers, without letters or numbers in front. One is right, and the others are mistakes a learner could really make. Never use "all of these" or "none of these".`,
          "answer: the right option, copied exactly.",
          "explanation: one or two sentences on why it's right.",
          "If there are book passages, ask only about what they say.",
          language === "en" ? "Write all of it in English." : `Write all of it in ${language === "hi" ? "Hindi, in Devanagari" : ABOUT[language].script} script.`,
        ].join("\n"),
      }],
    },
    "tutor_quiz",
    answer.refine((a) => checkTutorQuiz(a, language) !== null, "Not a question we can use"),
  );
  return checkTutorQuiz(raw, language)!;
}

/** The question as text, for the saved lesson. Professor Bee reads it when the learner asks more. */
export function quizAsText({ question, options = [], correctIndex = 0, explanation }: TutorQuizQuestion, language: TutorLanguage): string {
  const list = options.map((o, i) => `${"ABCD"[i]}. ${o}`).join("\n");
  return `${question}\n\n${list}\n\n${RIGHT[language]}: ${"ABCD"[correctIndex]}. ${explanation}`;
}
