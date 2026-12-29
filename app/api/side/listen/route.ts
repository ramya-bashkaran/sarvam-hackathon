import { createHash } from "node:crypto";
import { z } from "zod";
import { checkReading, must } from "@/lib/bee/prepare";
import { splitLongParagraph } from "@/lib/books/text";
import { LANGUAGES } from "@/lib/languages";
import { SarvamError } from "@/lib/sarvam/client";
import { READING, readingExpression } from "@/lib/sarvam/expression";
import { speak, STORYTELLERS } from "@/lib/sarvam/speech";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { needsWork } from "@/lib/side";
import { sideVersion } from "@/lib/sideVersion";

export const maxDuration = 60;

const asked = z.object({
  bookId: z.uuid(), chapter: z.coerce.number().int().min(0).max(599),
  // A saved chapter's audio holds up to 5,000 parts.
  paragraph: z.coerce.number().int().min(0).max(4999), into: z.enum(LANGUAGES),
});

const audio = (body: Blob | Uint8Array<ArrayBuffer>) => new Response(body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600" } });

/** One paragraph of "Side by side", read aloud in the language it was translated into. Voiced once for each reader, then replayed. */
export async function GET(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to listen.");
  const parsed = asked.safeParse(Object.fromEntries(new URL(httpRequest.url).searchParams));
  if (!parsed.success) return problem(404, "We couldn't find that part of the book.");
  const { bookId, chapter, paragraph, into } = parsed.data;

  try {
    const { book } = await checkReading(supabase, reader.id, { bookId, chapter, wholeBook: false });
    const key = { book_id: bookId, chapter_position: chapter };
    const row = must(await supabase.from("chapters").select("paragraphs").eq("book_id", bookId).eq("position", chapter).maybeSingle()) as { paragraphs: string[] } | null;
    const original = row?.paragraphs[paragraph];
    if (!original) return problem(404, "We couldn't find that part of the book.");
    // A line that is already in this language is shown as it is, and was never translated.
    const text = needsWork(original, into)
      ? (must(await supabase.from("side_texts").select("content").match({ ...key, side: into, paragraph, version: sideVersion(original, into) }).limit(1).maybeSingle()) as { content: string } | null)?.content
      : original;
    if (!text || !/[\p{L}\p{N}]/u.test(text)) return problem(404, "This part isn't ready to be read aloud yet.");

    const version = createHash("sha256").update(JSON.stringify(["side", into, STORYTELLERS[into], READING, paragraph, text])).digest("hex").slice(0, 16);
    const find = async () => must(await supabase.from("narrations").select("id, folder").match({ ...key, version }).order("user_id", { nullsFirst: true }).limit(1).maybeSingle()) as { id: string; folder: string } | null;
    let narration = await find();
    if (!narration) {
      const { error } = await supabase.from("narrations").insert({ ...key, version, clips: 1 });
      if (error && error.code !== "23505") throw new Error(error.message);
      narration = await find();
    }
    if (!narration) throw new Error("The narration was not saved");

    const files = supabase.storage.from("narrations");
    const path = `${narration.folder}/${narration.id}/0.mp3`;
    const saved = await files.download(path);
    if (saved.data) return audio(saved.data);

    const pieces = splitLongParagraph(text, 2400).slice(0, 4);
    const claim = must(await supabase.rpc("claim_narration", { narration: narration.id, clip_number: 0, characters: Math.min(2500, pieces.join(" ").length) }));
    if (claim === "limit") return problem(429, "That's all the reading aloud for today. You can read on, and it's back tomorrow.");
    if (claim !== "ok") return problem(503, "This part couldn't be read aloud. Read it yourself, or go to the next page.");
    const how = readingExpression(book.genre, null);
    const sounds = await Promise.all(pieces.map((piece) => speak(piece, into, STORYTELLERS[into], how)));
    // MP3 files can be played one after another as one file.
    const sound = new Uint8Array(await new Blob(sounds).arrayBuffer());
    const { error } = await files.upload(path, sound, { contentType: "audio/mpeg" });
    if (error) console.error("Could not save side by side audio", error.message);
    return audio(sound);
  } catch (error) {
    if (error instanceof SarvamError && (error.code === "failed" || error.code === "invalid" || error.code === "timeout")) return problem(503, "This part couldn't be read aloud. Try again.");
    return explain(error);
  }
}
