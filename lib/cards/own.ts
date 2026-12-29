import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ask } from "@/lib/check";
import type { Question } from "@/lib/sarvam/decide";
import type { Idea } from "@/lib/talk/guide";
import type { TalkLine } from "@/lib/talk/types";
import { MAX_FIELD, MAX_SOURCE, type CardDraft, type CardFields } from "./types";

/** Prism has to be this sure before one of the reader's lines goes on their card. */
const SURE = 0.6;
const SURE_OF_PASSAGE = 0.5;
const WANTED = {
  my_example: "In which line does the reader tell something that happened in their own life, or something they do themselves? What they think about the book doesn't count.",
  next_step: "In which line does the reader say what they themselves will do or try from now on?",
} as const;
type Field = keyof typeof WANTED;

/**
 * Fills an empty example or next step with the reader's own line, when they gave one and the draft missed it. Prism only points at a line, so the words are always theirs.
 * An example that repeats the next step is taken out. One from the reader's first line, which is about the chapter, is asked about again.
 */
export async function findOwnWords(supabase: SupabaseClient, lines: TalkLine[], drafted: CardFields): Promise<CardFields> {
  const { my_example: example, next_step: next } = drafted;
  const repeated = Boolean(example && next && (next.includes(example) || example.includes(next)));
  const fields = repeated ? { ...drafted, my_example: "" } : drafted;
  const opening = lines.find((l) => l.role === "reader")?.content ?? "";
  const doubtful = Boolean(fields.my_example && opening.includes(fields.my_example));
  const own = lines.filter((l) => l.role === "reader" && l.content.length <= MAX_FIELD);
  const missing = (Object.keys(WANTED) as Field[]).filter((field) => !fields[field] || (field === "my_example" && doubtful));
  // The first line answers BookieBee's question about the chapter.
  if (!missing.length || own.length < 2) return fields;
  const options = { ...Object.fromEntries(own.map((l) => [`line_${l.position}`, l.content])), none: "The reader didn't say this in any line." };
  const conversation = lines.map((l) => `${l.role === "reader" ? "Reader" : "BookieBee"}: ${l.content}`).join("\n").slice(-12_000);
  const chances = await ask(supabase, { conversation }, Object.fromEntries(missing.map((field): [string, Question] => [field, { type: "choice", instructions: WANTED[field], criteria: options }])));
  const filled = { ...fields };
  if (doubtful && chances?.my_example) filled.my_example = "";
  for (const field of missing) {
    const line = own.find((l) => (chances?.[field]?.[`line_${l.position}`] ?? 0) > SURE);
    if (line && !Object.values(filled).includes(line.content)) filled[field] = line.content;
  }
  return filled;
}

/** Finds the passage a card came from when the draft named none. Prism only picks one of the chapter's ideas, so the passage is always the book's own. */
export async function findPassage(supabase: SupabaseClient, card: Pick<CardFields, "name" | "idea">, ideas: Idea[], paragraphs: string[]): Promise<CardDraft["source"]> {
  const placed = ideas.filter((idea) => idea.paragraph !== null && paragraphs[idea.paragraph]);
  if (!placed.length) return null;
  const options = { ...Object.fromEntries(placed.map((idea, i) => [`idea_${i + 1}`, idea.text])), none: "None of these is what the card is about." };
  const chances = await ask(supabase, { card: `${card.name}\n${card.idea}` }, { from: { type: "choice", instructions: "Which idea from the chapter is this card closest to? They can be in different words or languages.", criteria: options } });
  const found = placed.find((_, i) => (chances?.from?.[`idea_${i + 1}`] ?? 0) > SURE_OF_PASSAGE);
  return found ? { paragraph: found.paragraph!, quote: paragraphs[found.paragraph!].slice(0, MAX_SOURCE) } : null;
}
