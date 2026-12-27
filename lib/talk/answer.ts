import "server-only";
import { BeeProblem } from "@/lib/bee/prepare";
import { SarvamError } from "@/lib/sarvam/client";

export const problem = (status: number, message: string) => Response.json({ message }, { status });

/** Turns anything that went wrong into a message a reader can act on. */
export function explain(error: unknown): Response {
  if (error instanceof BeeProblem) return problem(error.status, error.message);
  if (error instanceof SarvamError) return problem(503, error.message);
  console.error("The talk failed", error);
  return problem(500, "Something went wrong. Try again.");
}
