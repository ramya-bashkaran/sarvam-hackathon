import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "@/lib/must";
import { decide, type Question } from "@/lib/sarvam/decide";
import { isIndian } from "@/lib/languages";

/** How many characters of a chapter Prism reads. Indian languages use more tokens for each character than English. */
const MOST = { english: 60_000, indian: 14_000 };
/** Paragraphs read on each side of the one that matters, when a chapter is too long to read whole. */
const NEARBY = 3;
/** Below this, Prism is fairly sure the answer is no. Anything less certain gets the benefit of the doubt. */
export const DOUBT = 0.35;

/** The part of a chapter that a check needs: all of it if it fits, or the paragraphs around `places`. */
export function evidence(paragraphs: string[], places: number[] = []): string | null {
  const limit = paragraphs.slice(0, 20).some(isIndian) ? MOST.indian : MOST.english;
  const whole = paragraphs.join("\n");
  if (whole.length <= limit) return whole;
  const near = paragraphs.filter((_, i) => places.some((place) => Math.abs(i - place) <= NEARBY)).join("\n…\n");
  return near && near.length <= limit ? near : null;
}

/** Asks Prism to check something a model wrote. Null when it can't, and then what was written is used as it is. */
export async function ask(supabase: SupabaseClient, state: Record<string, string>, questions: Record<string, Question>): Promise<Record<string, Record<string, number>> | null> {
  try {
    if (!must(await supabase.rpc("claim_decision"))) return null;
    return await decide(state, questions, { timeoutMs: 8000, tries: 1 });
  } catch (error) {
    console.error("Prism couldn't check this", (error as Error).message);
    return null;
  }
}

export const doubtful = (chances: Record<string, number> | undefined) => (chances?.yes ?? 1) < DOUBT;

/** Whether the chapter supports a summary of it. */
export async function fits(supabase: SupabaseClient, paragraphs: string[], summary: string): Promise<boolean> {
  const chapter = evidence(paragraphs);
  if (!chapter) return true;
  const chances = await ask(supabase, { chapter, summary }, {
    fits: { type: "noul", instructions: "Does the chapter support everything the summary says? They can be in different languages." },
  });
  return !doubtful(chances?.fits);
}

/** How many lines of a script are checked one by one. */
const MOST_LINES = 30;
/** Below this length a line is a quick reaction, with nothing in it to be wrong. */
const REACTION = 50;

/** Checks words meant to be heard before a story's chapter: whether they give away the rest of it, and which lines get the opening wrong. Prism has to be fairly sure. */
export async function checkEpisode(supabase: SupabaseClient, { opening, rest }: { opening: string[]; rest: string[] }, lines: string[]): Promise<{ leaks: boolean; wrong: string[] }> {
  const start = evidence(opening);
  const later = rest.length ? evidence(rest, [rest.length - 1]) : null;
  const facts = start ? lines.filter((l) => l.length >= REACTION).slice(0, MOST_LINES) : [];
  if (!later && !facts.length) return { leaks: false, wrong: [] };
  const questions: Record<string, Question> = Object.fromEntries(facts.map((line, i) => [`line_${i + 1}`, {
    type: "noul", instructions: { question: "Does this line state something about the story that the opening shows is wrong, such as who did what, with whom, or in what order? Guesses, questions, opinions and the speaker's own life don't count.", line },
  }]));
  if (later) questions.gives_away = { type: "noul", instructions: "Do the words tell someone who hasn't read the chapter about an event that happens in the rest of it? Teasing that something will happen, without saying what, doesn't count." };
  const chances = await ask(supabase, { ...(start && { opening: start }), ...(later && { rest_of_chapter: later }), words: lines.join("\n") }, questions);
  const sure = (id: string) => (chances?.[id]?.yes ?? 0) > 1 - DOUBT;
  return { leaks: sure("gives_away"), wrong: facts.filter((_, i) => sure(`line_${i + 1}`)) };
}

/** A choice can have 255 options, and one of them is "none". */
const MOST_PLACES = 250;
/** Below this, no one paragraph stands out as the place an idea comes from. */
const FOUND = 0.3;

/** Every paragraph as an option, named by how it starts. Null when the chapter is too long to ask about whole. */
function places(paragraphs: string[], chapter: string): Record<string, string> | null {
  if (paragraphs.length > MOST_PLACES || chapter !== paragraphs.join("\n")) return null;
  const options = Object.fromEntries(paragraphs.map((p, i) => [`p${i}`, `The paragraph that starts: ${p.slice(0, 100)}`]));
  return evidence([chapter, ...Object.values(options)]) ? { ...options, none: "No paragraph shows this idea more than the others." } : null;
}

/**
 * The ideas a chapter supports, each with the paragraph it comes from. When none seem supported, Prism is more likely to be
 * wrong than all of them, so all are kept. An idea that points at no paragraph gets one, if Prism finds it.
 */
export async function supported<T extends { text: string; paragraph: number | null }>(supabase: SupabaseClient, paragraphs: string[], ideas: T[]): Promise<T[]> {
  const chapter = evidence(paragraphs, ideas.flatMap((i) => i.paragraph ?? []));
  if (!chapter) return ideas;
  const options = places(paragraphs, chapter);
  const chances = await ask(supabase, { chapter }, Object.fromEntries(ideas.flatMap((idea, i): [string, Question][] => [
    [`idea_${i + 1}`, { type: "noul", instructions: { question: "Does the chapter show or say this idea? It can be in other words, or in another language.", idea: idea.text } }],
    ...(idea.paragraph === null && options ? [[`place_${i + 1}`, { type: "choice", instructions: { question: "Which paragraph of the chapter shows this idea best?", idea: idea.text }, criteria: options }] as [string, Question]] : []),
  ])));
  const placed = ideas.map((idea, i) => ({ ...idea, paragraph: idea.paragraph ?? likeliest(chances?.[`place_${i + 1}`]) }));
  const good = placed.filter((_, i) => !doubtful(chances?.[`idea_${i + 1}`]));
  return good.length ? good : placed;
}

function likeliest(chances: Record<string, number> | undefined): number | null {
  const [best, chance] = Object.entries(chances ?? {}).sort((a, b) => b[1] - a[1])[0] ?? ["none", 0];
  return best === "none" || chance < FOUND ? null : Number(best.slice(1));
}
