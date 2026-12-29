import { createHash } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { checkReading, must } from "@/lib/bee/prepare";
import { moodAt, type Scene } from "@/lib/mood";
import { clipsOf } from "@/lib/narrate";
import { SarvamError } from "@/lib/sarvam/client";
import { hearWords } from "@/lib/sarvam/listen";
import { READING, readingExpression } from "@/lib/sarvam/expression";
import { speak, STORYTELLERS, tellersFor } from "@/lib/sarvam/speech";
import { speakAs } from "@/lib/sarvam/voices";
import { createAdminClient } from "@/lib/supabase/admin";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { timeWords } from "@/lib/timing";
import type { Language } from "@/lib/languages";

export const maxDuration = 60;

/** The narration's id goes along, so the page can look up when each word is said. */
const audio = (body: Blob | Uint8Array<ArrayBuffer>, narration: string) =>
  new Response(body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600", "X-Narration": narration } });

/** Sarvam can time the words of 30 seconds of sound. Its MP3s hold 16,000 bytes a second. */
const MOST_TIMED = 30 * 16_000;

/** Works out when each word is said, after the sound has gone out. The page follows the voice by guesswork until this is saved, or if it fails. */
async function saveTimes(narration: string, clip: number, text: string, language: Language, sound: Uint8Array<ArrayBuffer>) {
  if (sound.byteLength > MOST_TIMED) return;
  try {
    const places = timeWords(text, await hearWords(new Blob([sound], { type: "audio/mpeg" }), language));
    if (places) must(await createAdminClient().from("narration_words").insert({ narration_id: narration, clip, places }));
  } catch (error) {
    console.error("Could not time the words", (error as Error).message);
  }
}

/** One clip of a chapter, read aloud. It is voiced the first time someone hears it, then replayed from storage. */
export async function GET(httpRequest: Request, { params }: RouteContext<"/api/narrate/[bookId]/[chapter]/[clip]">) {
  const asked = await params;
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to listen.");
  if (!z.uuid().safeParse(asked.bookId).success || !/^\d{1,3}$/.test(asked.chapter) || !/^\d{1,4}$/.test(asked.clip)) return problem(404, "We couldn't find that part of the book.");
  const chapter = Number(asked.chapter);
  const number = Number(asked.clip);

  try {
    const { book } = await checkReading(supabase, reader.id, { bookId: asked.bookId, chapter, wholeBook: false });
    const row = must(await supabase.from("chapters").select("paragraphs").eq("book_id", asked.bookId).eq("position", chapter).maybeSingle()) as { paragraphs: string[] } | null;
    const clips = clipsOf(row?.paragraphs ?? []);
    const clip = clips[number];
    if (!clip) return problem(404, "We couldn't find that part of the book.");

    // The voice the reader copied. When it isn't theirs, or they deleted it, the storyteller reads.
    const asking = new URL(httpRequest.url).searchParams.get("voice");
    const loved = z.uuid().safeParse(asking).success
      ? (must(await supabase.from("reader_voices").select("id").eq("id", asking!).maybeSingle()) as { id: string } | null)
      : null;
    const version = createHash("sha256").update(JSON.stringify([loved ? loved.id : tellersFor(clips.map((c) => c.language)), READING, clips.map((c) => c.text)])).digest("hex").slice(0, 16);
    const find = async () => must(await supabase.from("narrations").select("id, user_id, folder").eq("book_id", asked.bookId).eq("chapter_position", chapter).eq("version", version)
      .order("user_id", { nullsFirst: true }).limit(1).maybeSingle()) as { id: string; user_id: string | null; folder: string } | null;
    let narration = await find();
    if (!narration) {
      // Two clips can be asked for at once. The second one finds what the first one made.
      const { error } = await supabase.from("narrations").insert({ book_id: asked.bookId, chapter_position: chapter, version, clips: clips.length, voice_id: loved?.id ?? null });
      if (error && error.code !== "23505") throw new Error(error.message);
      narration = await find();
    }
    if (!narration) throw new Error("The narration was not saved");

    const files = supabase.storage.from("narrations");
    const path = `${narration.folder}/${narration.id}/${number}.mp3`;
    const saved = await files.download(path);
    if (saved.data) return audio(saved.data, narration.id);

    const claim = must(await supabase.rpc("claim_narration", { narration: narration.id, clip_number: number, characters: clip.text.length }));
    if (claim === "limit") return problem(429, "That's all the reading aloud for today. You can read on, and it's back tomorrow.");
    if (claim !== "ok") return problem(503, "This part couldn't be read aloud. Skip to the next one, or read it yourself.");
    // The mood is used only when the page already found it. It isn't part of the version, so finding it later doesn't voice the chapter twice.
    const scenes = await supabase.from("chapter_moods").select("scenes").match({ book_id: asked.bookId, chapter_position: chapter, paragraphs: row!.paragraphs.length })
      .order("user_id", { nullsFirst: true }).limit(1).maybeSingle<{ scenes: Scene[] }>();
    const mood = scenes.data ? moodAt(scenes.data.scenes, clip.parts[0].paragraph) : null;
    const how = readingExpression(book.genre, mood);
    let sound: Uint8Array<ArrayBuffer>;
    if (loved) {
      // Sarvam's id for the voice is hidden from readers, so only the server can look it up.
      const { sarvam_id } = must(await createAdminClient().from("reader_voices").select("sarvam_id").match({ id: loved.id, user_id: reader.id }).single()) as { sarvam_id: string };
      sound = await speakAs(sarvam_id, clip.text, clip.language, how.pace);
    } else {
      sound = await speak(clip.text, clip.language, STORYTELLERS[clip.language], how);
    }
    const { error } = await files.upload(path, sound, { contentType: "audio/mpeg" });
    if (error) console.error("Could not save narration audio", error.message);
    const { id } = narration;
    after(() => saveTimes(id, number, clip.text, clip.language, sound));
    return audio(sound, id);
  } catch (error) {
    if (error instanceof SarvamError && (error.code === "failed" || error.code === "invalid" || error.code === "timeout")) return problem(503, "This part couldn't be read aloud. Try again, or skip to the next one.");
    return explain(error);
  }
}
