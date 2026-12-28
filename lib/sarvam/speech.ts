import "server-only";
import { call, SarvamError } from "./client";
import type { Expression } from "./expression";

/** Sarvam text to speech. https://docs.sarvam.ai/api-reference/text-to-speech/convert */

/** The podcast's voices. To change one, use another name from https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices */
export const VOICES = {
  en: { bee: "simran_en_conversation", friend: "dev_en_conversational" },
  ta: { bee: "meenakshi_ta_narration", friend: "gokul_ta_narration" },
} as const;

/** Who reads the book aloud. After a change, chapters are voiced again in the new voice. */
export const STORYTELLERS = { en: "chandrika_en_stories", ta: "vijay_ta_narration" } as const;

/** Turns up to 2,500 characters into an MP3. Without an expression, Sarvam uses its own. */
export async function speak(text: string, language: "en" | "ta", speaker: string, expression?: Expression): Promise<Uint8Array<ArrayBuffer>> {
  const json = { text, language_code: `${language}-IN`, model: "bulbul:v4-flash", speaker, output_audio_codec: "mp3", enable_preprocessing: true, ...expression };
  // How to say the names in names.json. Made with scripts/say-names.mjs.
  const names = process.env.SARVAM_DICTIONARY_ID?.trim();
  let response = await call("/text-to-speech", { json: names ? { ...json, dict_id: names } : json, timeoutMs: 40_000, accept: names ? [400, 404, 422] : [] });
  if (!response.ok) {
    // A list that is gone or mistyped must not stop the reading.
    console.error("Sarvam refused the list of names", response.status);
    response = await call("/text-to-speech", { json, timeoutMs: 40_000 });
  }
  const audio = (await response.json().catch(() => null))?.audios?.[0];
  if (typeof audio !== "string" || !audio) throw new SarvamError("invalid");
  return new Uint8Array(Buffer.from(audio, "base64"));
}
