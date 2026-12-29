import "server-only";
import { call, SarvamError } from "./client";
import { recording, transcribe } from "./listen";
import type { Language } from "@/lib/languages";

/** What a note should keep. Sarvam already drops "um", repeats and false starts. */
const RULES = "This is a reader's private note about a book. Keep their own words, opinions and language. Don't add ideas, a heading or a summary.";

/** Turns a spoken note of up to 30 seconds into tidy text. When tidying fails, it gives the plain words. https://docs.sarvam.ai/api-reference/dictate/clip */
export async function dictateNote(audio: Blob, language: Language, names: string[] = []): Promise<{ text: string; tidied: boolean }> {
  const form = recording(audio);
  form.set("language_code", `${language}-IN`);
  form.set("style", JSON.stringify({ preset: "clean", rules: RULES }));
  if (names.length) form.set("vocabulary", JSON.stringify(names.map((word) => ({ word }))));
  try {
    const response = await call("/v2/dictate", { form, timeoutMs: 25_000 });
    const answer = await response.json().catch(() => null);
    if (typeof answer?.text !== "string") throw new SarvamError("invalid");
    // `degraded` says why the tidying failed. `text` is then what was heard, word for word.
    if (answer.degraded) console.error("Sarvam could not tidy a note", String(answer.degraded).slice(0, 60));
    return { text: answer.text.trim(), tidied: !answer.degraded };
  } catch (error) {
    if (!(error instanceof SarvamError) || (error.code !== "failed" && error.code !== "invalid")) throw error;
    return { text: await transcribe(audio, language, names), tidied: false };
  }
}
