import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "@/lib/must";
import { decide, type Question } from "@/lib/sarvam/decide";

/** How many characters of a chapter Prism reads. Tamil uses more tokens for each character than English. */
const MOST = { en: 60_000, ta: 14_000 };
/** Paragraphs read on each side of the one that matters, when a chapter is too long to read whole. */
const NEARBY = 3;
/** Below this, Prism is fairly sure the answer is no. Anything less certain gets the benefit of the doubt. */
export const DOUBT = 0.35;

/** The part of a chapter that a check needs: all of it if it fits, or the paragraphs around `places`. */
export function evidence(paragraphs: string[], places: number[] = []): string | null {
  const limit = paragraphs.slice(0, 20).some((p) => /\p{Script=Tamil}/u.test(p)) ? MOST.ta : MOST.en;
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

/** Whether words meant to be heard before reading give away what happens in the rest of the chapter. Prism has to be fairly sure. */
export async function givesAway(supabase: SupabaseClient, rest: string[], words: string): Promise<boolean> {
  const later = evidence(rest, [rest.length - 1]);
  if (!later) return false;
  const chances = await ask(supabase, { rest_of_chapter: later, words }, {
    gives_away: { type: "noul", instructions: "Do the words tell someone who hasn't read the chapter about an event that happens in the rest of it? Teasing that something will happen, without saying what, doesn't count." },
  });
  return (chances?.gives_away?.yes ?? 0) > 1 - DOUBT;
}

/** The ideas a chapter supports. When none seem to, Prism is more likely to be wrong than all of them, so all are kept. */
export async function supported<T extends { text: string; paragraph: number | null }>(supabase: SupabaseClient, paragraphs: string[], ideas: T[]): Promise<T[]> {
  const chapter = evidence(paragraphs, ideas.flatMap((i) => i.paragraph ?? []));
  if (!chapter) return ideas;
  const chances = await ask(supabase, { chapter }, Object.fromEntries(ideas.map((idea, i): [string, Question] => [
    `idea_${i + 1}`, { type: "noul", instructions: { question: "Does the chapter show or say this idea? It can be in other words, or in another language.", idea: idea.text } },
  ])));
  const good = ideas.filter((_, i) => !doubtful(chances?.[`idea_${i + 1}`]));
  return good.length ? good : ideas;
}
