import type { TutorLanguage } from "./types";

/** Turns a recorded question into text. Throws a message the reader can act on. */
export async function hearQuestion(audio: Blob, language: TutorLanguage, signal?: AbortSignal): Promise<string> {
  const form = new FormData();
  form.set("audio", audio, "recording");
  form.set("language", language);
  const response = await fetch("/api/tutor/voice", { method: "POST", body: form, signal });
  const body = await response.json().catch(() => null);
  if (!response.ok || typeof body?.text !== "string") throw new Error(body?.message ?? "We couldn't turn that into text. Try again, or type instead.");
  return body.text;
}
