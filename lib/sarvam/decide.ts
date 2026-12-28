import "server-only";
import { z } from "zod";
import { call, SarvamError } from "./client";

export type Question =
  /** For a choice, what each option means. For a score, the levels from lowest to highest. */
  | { type: "choice" | "score"; instructions: string | Record<string, string>; criteria: Record<string, string> | string[] }
  /** Sarvam's name for a yes-or-no question. The answer has one entry, "yes". */
  | { type: "noul"; instructions: string | Record<string, string> };

const answers = z.object({
  answers: z.record(z.string(), z.union([
    z.object({ probabilities: z.record(z.string(), z.number()) }).transform((a) => a.probabilities),
    z.object({ noul: z.number() }).transform((a): Record<string, number> => ({ yes: a.noul })),
  ])),
});

/** Asks Sarvam Prism several questions about one text. Each answer is how likely every option is, and never words. */
export async function decide(state: string | Record<string, string>, questions: Record<string, Question>, { timeoutMs = 25_000, tries }: { timeoutMs?: number; tries?: number } = {}): Promise<Record<string, Record<string, number>>> {
  const response = await call("/v2/systemone", { json: { model: "sarvam-prism", state, questions }, timeoutMs, tries });
  const parsed = answers.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new SarvamError("invalid");
  return parsed.data.answers;
}
