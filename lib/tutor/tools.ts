import { z } from "zod";
import type { Tool, ToolCall } from "@/lib/sarvam/client";

/** What Professor Bee may ask for while it teaches. */

export const GET_BOOK_PASSAGE: Tool = {
  name: "get_book_passage",
  description: "Finds passages in the reader's book that match some words. Use it to teach from what the book says.",
  parameters: {
    type: "object",
    properties: { query: { type: "string", description: "Names, things or ideas to look for, in the language the book is written in. At most 12 words." } },
    required: ["query"],
    additionalProperties: false,
  },
};

export const EVALUATE_ANSWER: Tool = {
  name: "evaluate_answer",
  description: "Checks the reader's answer to a question you asked against the key points a good answer has. Use it before you tell them how they did.",
  parameters: {
    type: "object",
    properties: {
      answer: { type: "string", description: "What the reader said." },
      key_points: { type: "array", items: { type: "string" }, description: "One to six short words or phrases a good answer includes." },
    },
    required: ["answer", "key_points"],
    additionalProperties: false,
  },
};

const text = z.string().trim().min(2).max(300);
const arguments_ = {
  get_book_passage: z.object({ query: text }),
  evaluate_answer: z.object({ answer: z.string().trim().min(1).max(2000), key_points: z.array(text).min(1).max(6) }),
};

export type TutorToolName = keyof typeof arguments_;
export type TutorCall = { [N in TutorToolName]: { name: N; args: z.infer<(typeof arguments_)[N]> } }[TutorToolName];

/** The model wrote these arguments, so they are checked. Null when they can't be used. */
export function readCall(call: ToolCall): TutorCall | null {
  if (!Object.hasOwn(arguments_, call.name)) return null;
  try {
    const name = call.name as TutorToolName;
    return { name, args: arguments_[name].parse(JSON.parse(call.arguments)) } as TutorCall;
  } catch {
    return null;
  }
}

const same = (text: string) => text.normalize("NFC").toLowerCase();

/** Which key points the reader's answer covers. Plain word matching, so it never costs a request. */
export function checkAnswer(answer: string, keyPoints: string[]): { covered: string[]; missing: string[] } {
  const said = same(answer);
  const covered = keyPoints.filter((point) => said.includes(same(point)));
  return { covered, missing: keyPoints.filter((point) => !covered.includes(point)) };
}

export function evaluationAnswer(answer: string, keyPoints: string[]): string {
  const { covered, missing } = checkAnswer(answer, keyPoints);
  return `Covered: ${covered.join("; ") || "none"}\nMissing: ${missing.join("; ") || "none"}\nThis only matches words, so a right idea in other words may count as missing. Judge fairly, and be kind.`;
}
