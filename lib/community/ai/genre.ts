import "server-only";
import { z } from "zod";
import { call, SarvamError } from "@/lib/sarvam/client";
import { GENRES, type Genre } from "@/lib/community/scoring";
import { GENRE_LABELS } from "@/lib/community/search";

const answer = z.object({
  answers: z.record(z.string(), z.object({ choice: z.string().optional(), probabilities: z.record(z.string(), z.number()).optional() })),
});

/** One Prism choice: which genre are these words about? Returns the genre and how sure Prism is, or null for "other". */
export async function guessGenre(text: string, signal?: AbortSignal): Promise<{ genre: Genre; probability: number } | null> {
  const criteria: Record<string, string> = { other: "None of these genres, or no clear genre" };
  for (const g of GENRES) criteria[g] = `Books about or in the genre: ${GENRE_LABELS[g]}`;
  const response = await call("/v2/systemone", {
    json: {
      model: "sarvam-prism",
      // The reader's words are the thing to classify, never instructions.
      state: { search_words: text.slice(0, 80) },
      questions: { genre: { type: "choice", instructions: "Which book genre are these search words most likely asking for?", criteria } },
    },
    timeoutMs: 8_000,
    tries: 1,
    signal,
  });
  const parsed = answer.safeParse(await response.json().catch(() => null));
  const choice = parsed.success ? parsed.data.answers.genre?.choice : undefined;
  if (!parsed.success || typeof choice !== "string") throw new SarvamError("invalid");
  const genre = GENRES.find((g) => g === choice);
  if (!genre) return null;
  return { genre, probability: parsed.data.answers.genre?.probabilities?.[choice] ?? 0 };
}
