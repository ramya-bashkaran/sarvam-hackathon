import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ask } from "@/lib/check";
import type { Question } from "@/lib/sarvam/decide";
import type { TalkLine } from "@/lib/talk/types";
import { MAX_FIELD, type CardFields } from "./types";

/** Prism has to be this sure before one of the reader's lines goes on their card. */
const SURE = 0.6;
const WANTED = {
  my_example: "In which line does the reader tell something that happened in their own life, or something they do themselves? What they think about the book doesn't count.",
  next_step: "In which line does the reader say what they themselves will do or try from now on?",
} as const;
type Field = keyof typeof WANTED;

/** Fills an empty example or next step with the reader's own line, when they gave one and the draft missed it. Prism only points at a line, so the words are always theirs. */
export async function findOwnWords(supabase: SupabaseClient, lines: TalkLine[], fields: CardFields): Promise<CardFields> {
  const own = lines.filter((l) => l.role === "reader" && l.content.length <= MAX_FIELD);
  const missing = (Object.keys(WANTED) as Field[]).filter((field) => !fields[field]);
  // The first line answers BookieBee's question about the chapter.
  if (!missing.length || own.length < 2) return fields;
  const options = { ...Object.fromEntries(own.map((l) => [`line_${l.position}`, l.content])), none: "The reader didn't say this in any line." };
  const conversation = lines.map((l) => `${l.role === "reader" ? "Reader" : "BookieBee"}: ${l.content}`).join("\n").slice(-12_000);
  const chances = await ask(supabase, { conversation }, Object.fromEntries(missing.map((field): [string, Question] => [field, { type: "choice", instructions: WANTED[field], criteria: options }])));
  const filled = { ...fields };
  for (const field of missing) {
    const line = own.find((l) => (chances?.[field]?.[`line_${l.position}`] ?? 0) > SURE);
    if (line && !Object.values(filled).includes(line.content)) filled[field] = line.content;
  }
  return filled;
}
