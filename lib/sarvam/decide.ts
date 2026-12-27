import "server-only";
import { z } from "zod";
import { call, SarvamError } from "./client";

export interface Question {
  type: "choice" | "score";
  instructions: string | Record<string, string>;
  /** For a choice, what each option means. For a score, the levels from lowest to highest. */
  criteria: Record<string, string> | string[];
}

const answers = z.object({ answers: z.record(z.string(), z.object({ probabilities: z.record(z.string(), z.number()) })) });

/** Asks Sarvam Prism several questions about one text. Each answer is how likely every option is, and never words. */
export async function decide(state: string | Record<string, string>, questions: Record<string, Question>): Promise<Record<string, Record<string, number>>> {
  const response = await call("/v2/systemone", { json: { model: "sarvam-prism", state, questions }, timeoutMs: 25_000 });
  const parsed = answers.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new SarvamError("invalid");
  return Object.fromEntries(Object.entries(parsed.data.answers).map(([id, answer]) => [id, answer.probabilities]));
}
