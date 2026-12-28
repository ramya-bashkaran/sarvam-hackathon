import "server-only";
import { z } from "zod";
import { call } from "@/lib/sarvam/client";

export interface ModerationResult {
  isToxic: boolean;
  isSpoiler: boolean;
  toxicProb: number;
  spoilerProb: number;
  intent: "discussion" | "question" | "social" | "spam" | "other" | string;
  flagged: boolean;
}

const prismAnswerSchema = z.object({
  answers: z.record(
    z.string(),
    z.object({
      type: z.enum(["noul", "choice", "score"]).optional(),
      noul: z.number().optional(),
      choice: z.string().optional(),
      probabilities: z.record(z.string(), z.number()).optional(),
    })
  ),
});

const TOXIC_THRESHOLD = 0.85;
const SPOILER_THRESHOLD = 0.85;

/** Batched Sarvam Prism moderation call answering toxic, spoiler, and intent questions in a single request. */
export async function moderateMessage(text: string): Promise<ModerationResult> {
  const trimmed = text.trim();
  // Skip AI call for very short messages (e.g. "hi", "ok", "yes")
  if (trimmed.length < 4) {
    return { isToxic: false, isSpoiler: false, toxicProb: 0, spoilerProb: 0, intent: "social", flagged: false };
  }

  try {
    const questions = {
      toxic: {
        type: "noul",
        instructions: "Is this message toxic, abusive, hateful, profane, or harassing?",
      },
      spoiler: {
        type: "noul",
        instructions: "Does this message reveal major book plot twists, surprise endings, character deaths, or spoilers?",
      },
      intent: {
        type: "choice",
        instructions: "What is the primary nature of this discussion message?",
        criteria: {
          discussion: "On-topic book or chapter discussion and thoughts",
          question: "A question asking about the story or reading",
          social: "Friendly greeting, celebration, or general community chat",
          spam: "Off-topic advertisement, spam, or gibberish",
          other: "None of the above",
        },
      },
    };

    const response = await call("/v2/systemone", {
      json: { model: "sarvam-prism", state: trimmed, questions },
      timeoutMs: 15_000,
      tries: 1, // Don't block real-time chat with excessive retries
    });

    const parsed = prismAnswerSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) {
      return { isToxic: false, isSpoiler: false, toxicProb: 0, spoilerProb: 0, intent: "other", flagged: false };
    }

    const answers = parsed.data.answers;
    const toxicProb = answers.toxic?.noul ?? 0;
    const spoilerProb = answers.spoiler?.noul ?? 0;
    const intentChoice = answers.intent?.choice ?? "discussion";

    const isToxic = toxicProb >= TOXIC_THRESHOLD;
    const isSpoiler = spoilerProb >= SPOILER_THRESHOLD;
    const flagged = isToxic || isSpoiler || intentChoice === "spam";

    return {
      isToxic,
      isSpoiler,
      toxicProb,
      spoilerProb,
      intent: intentChoice,
      flagged,
    };
  } catch (error) {
    console.error("Community AI moderation failed:", (error as Error).message);
    // Fail safe: allow message through when Sarvam is busy or offline
    return { isToxic: false, isSpoiler: false, toxicProb: 0, spoilerProb: 0, intent: "other", flagged: false };
  }
}
