import { BeeProblem, must } from "@/lib/bee/prepare";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { transcribe } from "@/lib/sarvam/listen";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { MAX_RECORDING } from "@/lib/voice";

export const maxDuration = 60;

/** Turns a short recording into text the reader can check before sending. The recording isn't saved. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to use your voice.");
  const tooLong = () => problem(413, "That recording is too long. Keep it under 30 seconds.");
  if (Number(httpRequest.headers.get("content-length")) > MAX_RECORDING + 2000) return tooLong();
  const form = await httpRequest.formData().catch(() => null);
  const audio = form?.get("audio");
  const language = form?.get("language");
  if (!(audio instanceof Blob) || !/^audio\/(webm|mp4|ogg|mpeg|wav|aac)\b/.test(audio.type) || audio.size < 500 || (language !== "en" && language !== "ta")) return problem(400, "We didn't hear anything. Try again, or type instead.");
  if (audio.size > MAX_RECORDING) return tooLong();
  try {
    if (!sarvamIsReady()) throw new SarvamError("setup");
    if (!must(await supabase.rpc("claim_speech"))) throw new BeeProblem(429, "That's all the recordings for today. You can still type.");
    const text = await transcribe(audio, language);
    if (!text) throw new BeeProblem(422, "We didn't catch any words. Try again, or type instead.");
    return Response.json({ text });
  } catch (error) {
    if (error instanceof SarvamError && (error.code === "failed" || error.code === "invalid")) return problem(503, "We couldn't turn that into text. Try again, or type instead.");
    return explain(error);
  }
}
