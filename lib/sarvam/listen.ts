import "server-only";
import { z } from "zod";
import type { HeardWord } from "@/lib/timing";
import { call, SarvamError } from "./client";
import type { Language } from "@/lib/languages";

/** A form with one recording in it. */
export function recording(audio: Blob): FormData {
  const form = new FormData();
  // Sarvam works out the format itself. Browsers add details like ";codecs=opus", which it doesn't need.
  const type = audio.type.split(";")[0];
  form.set("file", new Blob([audio], { type }), `recording.${type.split("/")[1] || "webm"}`);
  return form;
}

/** Turns a recording of up to 30 seconds into text. `names` are words it should listen for, up to 50. https://docs.sarvam.ai/api-reference/speech-to-text/transcribe */
export async function transcribe(audio: Blob, language: Language, names: string[] = []): Promise<string> {
  const form = recording(audio);
  form.set("model", "saaras:v4");
  form.set("mode", "transcribe");
  form.set("language_code", `${language}-IN`);
  if (names.length) form.set("keyterms", JSON.stringify(names));
  const response = await call("/speech-to-text", { form, timeoutMs: 25_000 });
  const text = (await response.json().catch(() => null))?.transcript;
  if (typeof text !== "string") throw new SarvamError("invalid");
  return text.trim();
}

const timed = z.object({ words: z.array(z.object({ text: z.string(), start: z.number(), end: z.number() })) });

/** When each word of a recording of up to 30 seconds is said. https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/how-to/word-level-timestamps */
export async function hearWords(audio: Blob, language: Language): Promise<HeardWord[]> {
  const form = recording(audio);
  form.set("model", "saaras:v4");
  form.set("mode", "transcribe");
  form.set("language_code", `${language}-IN`);
  form.set("timestamp_granularity", "word");
  const response = await call("/speech-to-text", { form, timeoutMs: 25_000, tries: 1 });
  const parsed = timed.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new SarvamError("invalid");
  return parsed.data.words;
}
