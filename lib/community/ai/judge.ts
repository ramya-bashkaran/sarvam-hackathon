import "server-only";
import { z } from "zod";
import { call, SarvamError } from "@/lib/sarvam/client";

const answer = z.object({ answers: z.record(z.string(), z.object({ noul: z.number().optional() })) });

/** How likely a yes/no question is "yes" for this state, from 0 to 1. Throws a SarvamError when Sarvam can't say. */
export async function likelyYes(state: Record<string, string>, instructions: string, signal?: AbortSignal): Promise<number> {
  const response = await call("/v2/systemone", {
    json: { model: "sarvam-prism", state, questions: { verdict: { type: "noul", instructions } } },
    timeoutMs: 15_000,
    tries: 1,
    signal,
  });
  const parsed = answer.safeParse(await response.json().catch(() => null));
  const value = parsed.success ? parsed.data.answers.verdict?.noul : undefined;
  if (typeof value !== "number") throw new SarvamError("invalid");
  return value;
}

/** A free-text answer is accepted when Prism is this sure it means the same as the key. */
export const ACCEPT_AT = 0.85;

/** Whether a reader's free-text answer means the same as the expected one. */
export async function sameAnswer(question: string, expected: string, given: string): Promise<boolean> {
  const chance = await likelyYes(
    { question: question.slice(0, 800), expected_answer: expected.slice(0, 200), reader_answer: given.slice(0, 300) },
    "Does the reader's answer name the same person, place, thing or word as the expected answer? Different spellings, a short form of a name, or a plural count as the same. A different thing does not.",
  );
  return chance >= ACCEPT_AT;
}

/** Whether a reader's prediction came true in the next chapter. */
export async function predictionCameTrue(question: string, prediction: string, chapter: string): Promise<boolean> {
  const chance = await likelyYes(
    { question: question.slice(0, 600), reader_prediction: prediction.slice(0, 500), next_chapter: chapter.slice(0, 12_000) },
    "Does what happens in the next chapter clearly match the reader's prediction? The main idea of the prediction must really happen. Vague or partly right predictions do not count.",
  );
  return chance >= ACCEPT_AT;
}
