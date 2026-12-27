import "server-only";
import { z } from "zod";
import { call, SarvamError } from "./client";

/** How many of Sarvam's 768 numbers are kept. The first ones carry the most meaning. */
const KEPT = 256;
/** How much goes in one request. */
const MOST_TEXTS = 64;
const MOST_CHARACTERS = 60_000;
/** Sarvam refuses the whole request when one text is too long. */
const LONGEST = 6000;

const PREFIX = { text: "title: none | text: ", query: "task: search result | query: " };
const answer = z.object({ data: z.array(z.object({ index: z.number(), embedding: z.array(z.number()).min(KEPT) })) });

/** Turns texts into numbers that stand for what they mean, in the form Postgres reads. Close meanings get close numbers. */
export async function embed(texts: string[], kind: keyof typeof PREFIX, signal?: AbortSignal): Promise<string[]> {
  const batches: string[][] = [];
  let characters = 0;
  for (const text of texts) {
    const input = PREFIX[kind] + text.slice(0, LONGEST);
    if (!batches.length || batches.at(-1)!.length >= MOST_TEXTS || characters + input.length > MOST_CHARACTERS) {
      batches.push([]);
      characters = 0;
    }
    batches.at(-1)!.push(input);
    characters += input.length;
  }
  const out: string[] = [];
  for (const input of batches) {
    const response = await call("/v2/embeddings", { json: { model: "embeddinggemma-2", input }, timeoutMs: 20_000, signal });
    const parsed = answer.safeParse(await response.json().catch(() => null));
    if (!parsed.success || parsed.data.data.length !== input.length) throw new SarvamError("invalid");
    // Search compares directions, so shortened numbers don't need scaling back.
    for (const { embedding } of parsed.data.data.sort((a, b) => a.index - b.index)) {
      out.push(`[${embedding.slice(0, KEPT).map((n) => Number(n.toFixed(5))).join()}]`);
    }
  }
  return out;
}
