import { z } from "zod";
import { BeeProblem } from "@/lib/bee/prepare";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { transcribe } from "@/lib/sarvam/listen";
import { speak } from "@/lib/sarvam/speech";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { spendTutor } from "@/lib/tutor/session";
import { PROFESSOR_EXPRESSION, PROFESSOR_VOICE, speakable } from "@/lib/tutor/voice";
import { TUTOR_LANGUAGES } from "@/lib/tutor/types";
import { MAX_RECORDING } from "@/lib/voice";
import { type Language, isLanguage } from "@/lib/languages";

export const maxDuration = 60;

const spoken = z.object({ text: z.string().trim().min(1).max(8000), language: z.enum(TUTOR_LANGUAGES) });

/**
 * The voice classroom. A recording (multipart form with `audio` and `language`) comes back as `{ text }`.
 * Text (JSON with `text` and `language`) comes back as Professor Bee's voice, an MP3. Neither is saved.
 */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to use your voice.");
  const listening = (httpRequest.headers.get("content-type") ?? "").startsWith("multipart/form-data");
  const tooLong = () => problem(413, "That recording is too long. Keep it under 30 seconds.");

  try {
    if (listening && Number(httpRequest.headers.get("content-length")) > MAX_RECORDING + 2000) return tooLong();
    let audio: Blob | null = null;
    let language: Language;
    let text = "";
    if (listening) {
      const form = await httpRequest.formData().catch(() => null);
      const clip = form?.get("audio");
      const said = form?.get("language");
      if (!(clip instanceof Blob) || !/^audio\/(webm|mp4|ogg|mpeg|wav|aac)\b/.test(clip.type) || clip.size < 500 || !isLanguage(said)) return problem(400, "We didn't hear anything. Try again, or type instead.");
      if (clip.size > MAX_RECORDING) return tooLong();
      audio = clip;
      language = said;
    } else {
      const body = spoken.safeParse(await httpRequest.json().catch(() => null));
      if (!body.success) return problem(400, "Professor Bee didn't understand that. Try again.");
      text = speakable(body.data.text);
      if (!text) return problem(400, "There is nothing to say aloud.");
      language = body.data.language;
    }

    if (!sarvamIsReady()) throw new SarvamError("setup");
    if (!(await spendTutor(supabase, "tutor_voice"))) throw new BeeProblem(429, "That's all the voice lessons for today. You can keep learning by typing.");

    if (audio) {
      const heard = await transcribe(audio, language);
      if (!heard) throw new BeeProblem(422, "We didn't catch any words. Try again, or type instead.");
      return Response.json({ text: heard });
    }
    const mp3 = await speak(text, language, PROFESSOR_VOICE[language], PROFESSOR_EXPRESSION);
    return new Response(mp3, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SarvamError && (error.code === "failed" || error.code === "invalid")) return problem(503, "Professor Bee couldn't do that with voice. Try again, or type instead.");
    return explain(error);
  }
}
