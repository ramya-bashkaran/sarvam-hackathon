import { z } from "zod";
import { must } from "@/lib/bee/prepare";
import type { Podcast } from "@/lib/podcast/types";
import { TONES } from "@/lib/sarvam/expression";
import { speak, VOICES } from "@/lib/sarvam/speech";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 120;

const audio = (body: Blob | Uint8Array<ArrayBuffer>) =>
  new Response(body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600" } });

/** One turn of an episode. It is voiced the first time someone hears it, then replayed from storage. */
export async function GET(_: Request, { params }: RouteContext<"/api/podcast/[podcastId]/[turn]">) {
  const { podcastId, turn: asked } = await params;
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to listen.");
  if (!z.uuid().safeParse(podcastId).success || !/^\d{1,2}$/.test(asked)) return problem(404, "We couldn't find that episode.");
  const turn = Number(asked);

  try {
    const podcast = must(await supabase.from("podcasts").select("id, language, lines, folder").eq("id", podcastId).maybeSingle()) as (Podcast & { folder: string }) | null;
    const line = podcast?.lines[turn];
    if (!podcast || !line) return problem(404, "We couldn't find that episode.");

    const files = supabase.storage.from("podcasts");
    const path = `${podcast.folder}/${podcast.id}/${turn}.mp3`;
    const saved = await files.download(path);
    if (saved.data) return audio(saved.data);

    if (!must(await supabase.rpc("claim_podcast_turn", { podcast: podcast.id, turn_number: turn }))) {
      return problem(503, "This part of the episode couldn't be voiced. You can read it instead.");
    }
    const sound = await speak(line.text, podcast.language, VOICES[podcast.language][line.host], line.tone && TONES[line.tone]);
    const { error } = await files.upload(path, sound, { contentType: "audio/mpeg" });
    if (error) console.error("Could not save podcast audio", error.message);
    return audio(sound);
  } catch (error) {
    return explain(error);
  }
}
