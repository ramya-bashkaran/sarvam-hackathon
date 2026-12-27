import { createHash } from "node:crypto";
import { z } from "zod";
import { checkReading, must } from "@/lib/bee/prepare";
import { clipsOf } from "@/lib/narrate";
import { SarvamError } from "@/lib/sarvam/client";
import { speak, STORYTELLERS } from "@/lib/sarvam/speech";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 60;

const audio = (body: Blob | Uint8Array<ArrayBuffer>) =>
  new Response(body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600" } });

/** One clip of a chapter, read aloud. It is voiced the first time someone hears it, then replayed from storage. */
export async function GET(_: Request, { params }: RouteContext<"/api/narrate/[bookId]/[chapter]/[clip]">) {
  const asked = await params;
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to listen.");
  if (!z.uuid().safeParse(asked.bookId).success || !/^\d{1,3}$/.test(asked.chapter) || !/^\d{1,4}$/.test(asked.clip)) return problem(404, "We couldn't find that part of the book.");
  const chapter = Number(asked.chapter);
  const number = Number(asked.clip);

  try {
    await checkReading(supabase, reader.id, { bookId: asked.bookId, chapter, wholeBook: false });
    const row = must(await supabase.from("chapters").select("paragraphs").eq("book_id", asked.bookId).eq("position", chapter).maybeSingle()) as { paragraphs: string[] } | null;
    const clips = clipsOf(row?.paragraphs ?? []);
    const clip = clips[number];
    if (!clip) return problem(404, "We couldn't find that part of the book.");

    const version = createHash("sha256").update(JSON.stringify([STORYTELLERS, clips.map((c) => c.text)])).digest("hex").slice(0, 16);
    const find = async () => must(await supabase.from("narrations").select("id, user_id, folder").eq("book_id", asked.bookId).eq("chapter_position", chapter).eq("version", version)
      .order("user_id", { nullsFirst: true }).limit(1).maybeSingle()) as { id: string; user_id: string | null; folder: string } | null;
    let narration = await find();
    if (!narration) {
      // Two clips can be asked for at once. The second one finds what the first one made.
      const { error } = await supabase.from("narrations").insert({ book_id: asked.bookId, chapter_position: chapter, version, clips: clips.length });
      if (error && error.code !== "23505") throw new Error(error.message);
      narration = await find();
    }
    if (!narration) throw new Error("The narration was not saved");

    const files = supabase.storage.from("narrations");
    const path = `${narration.folder}/${narration.id}/${number}.mp3`;
    const saved = await files.download(path);
    if (saved.data) return audio(saved.data);

    const claim = must(await supabase.rpc("claim_narration", { narration: narration.id, clip_number: number, characters: clip.text.length }));
    if (claim === "limit") return problem(429, "That's all the reading aloud for today. You can read on, and it's back tomorrow.");
    if (claim !== "ok") return problem(503, "This part couldn't be read aloud. Skip to the next one, or read it yourself.");
    const sound = await speak(clip.text, clip.language, STORYTELLERS[clip.language]);
    const { error } = await files.upload(path, sound, { contentType: "audio/mpeg" });
    if (error) console.error("Could not save narration audio", error.message);
    return audio(sound);
  } catch (error) {
    if (error instanceof SarvamError && (error.code === "failed" || error.code === "invalid" || error.code === "timeout")) return problem(503, "This part couldn't be read aloud. Try again, or skip to the next one.");
    return explain(error);
  }
}
