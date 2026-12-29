import "server-only";
import { call, SarvamError } from "./client";
import type { Language } from "@/lib/languages";

/** Sarvam's instant voice cloning, which is in beta. https://docs.sarvam.ai/api/api-guides-tutorials/voice-cloning/overview */

/** A recording Sarvam can't copy. The message is safe to show. */
export class VoiceProblem extends Error {}

/** Sarvam's names for what is wrong with a recording, in our words. */
const FIXES: Record<string, string> = {
  duration: "That was too short. Read the whole passage.",
  vocal_duration: "That was too short. Read the whole passage.",
  speech_ratio: "There was too much silence. Start reading right after you press Record.",
  leading_silence: "There was too much silence at the start. Start reading right after you press Record.",
  trailing_silence: "There was too much silence at the end. Press Stop when you finish reading.",
  clipping: "The sound was too loud. Move the phone a little further away.",
  snr: "There was too much noise around you. Try a quieter room.",
  volume: "We could hardly hear you. Hold the phone closer.",
  single_speaker: "We heard more than one person. Only one person should speak.",
};

/** Copies the voice in a recording, and gives Sarvam's id for it. It is tried once only, because a second try could leave a copy nobody knows about. */
export async function createVoice(audio: Blob, name: string, language: Language): Promise<string> {
  const form = new FormData();
  form.set("file", new Blob([audio], { type: "audio/wav" }), "voice.wav");
  form.set("name", name);
  form.set("language", `${language}-IN`);
  const response = await call("/voices/create", { form, timeoutMs: 70_000, tries: 1, accept: [403, 422] });
  const answer = await response.json().catch(() => null);
  if (response.status === 403) {
    if (answer?.error?.code === "TIER_LIMIT_REACHED") throw new VoiceProblem("There's no room for more voices right now. Try again another day.");
    throw new SarvamError("setup");
  }
  if (response.status === 422) {
    const failed: unknown[] = Array.isArray(answer?.error?.failed_checks) ? answer.error.failed_checks : [];
    console.error("Sarvam could not copy a voice", failed.map(String).join(", ").slice(0, 200));
    throw new VoiceProblem(failed.map((check) => FIXES[String(check)]).find(Boolean) ?? "Sarvam couldn't copy that recording. Try again in a quiet room.");
  }
  const id = answer?.data?.voice_id;
  if (typeof id !== "string" || !id) throw new SarvamError("invalid");
  return id;
}

/** Reads up to 1,000 characters in a copied voice, as an MP3. It speaks the way the recording did, so only the pace can change. */
export async function speakAs(voice: string, text: string, language: Language, pace: number): Promise<Uint8Array<ArrayBuffer>> {
  const form = new FormData();
  form.set("voice_id", voice);
  form.set("text", text);
  form.set("language_code", `${language}-IN`);
  form.set("pace", String(pace));
  form.set("output_audio_codec", "mp3");
  const answer = await (await call("/voices/clone", { form, timeoutMs: 45_000 })).json().catch(() => null);
  if (typeof answer?.audio_b64 !== "string" || !answer.audio_b64) throw new SarvamError("invalid");
  return new Uint8Array(Buffer.from(answer.audio_b64, "base64"));
}

/** Deletes a voice at Sarvam. One that is already gone counts as deleted. */
export async function deleteVoice(voice: string): Promise<void> {
  await call(`/voices/delete/${encodeURIComponent(voice)}`, { method: "DELETE", timeoutMs: 20_000, accept: [404] });
}
