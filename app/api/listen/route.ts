import { z } from "zod";
import { BeeProblem, must } from "@/lib/bee/prepare";
import { namesFor } from "@/lib/listening";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { dictateNote } from "@/lib/sarvam/dictate";
import { transcribe } from "@/lib/sarvam/listen";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { MAX_RECORDING } from "@/lib/voice";
import { isLanguage } from "@/lib/languages";

export const maxDuration = 60;

/** Which chapter the reader is speaking about, so its names are heard well. */
const about = z.object({ bookId: z.uuid(), chapter: z.coerce.number().int().min(0).max(599) });

/** Turns a short recording into text the reader can check before sending, or into a tidy note when `note` is set. The recording isn't saved. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to use your voice.");
  const tooLong = () => problem(413, "That recording is too long. Keep it under 30 seconds.");
  if (Number(httpRequest.headers.get("content-length")) > MAX_RECORDING + 2000) return tooLong();
  const form = await httpRequest.formData().catch(() => null);
  const audio = form?.get("audio");
  const language = form?.get("language");
  if (!(audio instanceof Blob) || !/^audio\/(webm|mp4|ogg|mpeg|wav|aac)\b/.test(audio.type) || audio.size < 500 || !isLanguage(language)) return problem(400, "We didn't hear anything. Try again, or type instead.");
  if (audio.size > MAX_RECORDING) return tooLong();
  try {
    if (!sarvamIsReady()) throw new SarvamError("setup");
    if (!must(await supabase.rpc("claim_speech"))) throw new BeeProblem(429, "That's all the recordings for today. You can still type.");
    const chapter = about.safeParse({ bookId: form?.get("bookId"), chapter: form?.get("chapter") });
    const names = chapter.success ? await namesFor(supabase, reader.id, chapter.data.bookId, chapter.data.chapter) : [];
    const { text, tidied } = form?.get("note") ? await dictateNote(audio, language, names) : { text: await transcribe(audio, language, names), tidied: false };
    if (!text) throw new BeeProblem(422, "We didn't catch any words. Try again, or type instead.");
    return Response.json({ text, tidied });
  } catch (error) {
    if (error instanceof SarvamError && (error.code === "failed" || error.code === "invalid")) return problem(503, "We couldn't turn that into text. Try again, or type instead.");
    return explain(error);
  }
}
