import { guardApi } from "@/lib/community/guard";
import { spendCommunityLimit } from "@/lib/community/ai/limits";
import { transcribe } from "@/lib/sarvam/listen";
import { asLanguage } from "@/lib/languages";

/** About a minute of speech. */
const MAX_AUDIO_BYTES = 2_000_000;

export async function POST(req: Request) {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;

  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  const language = asLanguage(form?.get("language"));
  if (!(file instanceof Blob) || file.size === 0 || file.size > MAX_AUDIO_BYTES) {
    return Response.json({ error: "bad_audio" }, { status: 400 });
  }
  if (!(await spendCommunityLimit(guarded.supabase, "community_ai_helper"))) {
    return Response.json({ error: "limit" }, { status: 429 });
  }

  try {
    return Response.json({ text: await transcribe(file, language) });
  } catch (error) {
    console.error("Community speech transcription failed:", (error as Error).message);
    return Response.json({ error: "transcription_failed" }, { status: 502 });
  }
}
