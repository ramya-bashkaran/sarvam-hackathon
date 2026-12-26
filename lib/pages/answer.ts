import "server-only";
import { SarvamError } from "@/lib/sarvam/client";
import { explain, problem } from "@/lib/talk/answer";

const MESSAGES = {
  setup: "Page reading isn't connected yet. The team needs to add the Sarvam key.",
  credits: "Readora has run out of Sarvam credits. The team needs to top them up.",
  busy: "Sarvam is busy right now. Try again in a minute.",
  timeout: "Sarvam took too long to answer. Try again.",
  failed: "Sarvam couldn't read those pages. Try again.",
  invalid: "Sarvam couldn't read those pages. Try again.",
};

export const explainPages = (error: unknown) => (error instanceof SarvamError ? problem(503, MESSAGES[error.code]) : explain(error));
