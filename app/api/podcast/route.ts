import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { writeScript } from "@/lib/podcast/script";
import { podcastRequest, type Podcast } from "@/lib/podcast/types";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { getGuide } from "@/lib/talk/guide";

export const maxDuration = 180;

const FULL = "Readora has made all the episodes it can today. Come back tomorrow, or start reading.";

/** Writes the episode for a chapter, or returns the one already made. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to listen.");
  const parsed = podcastRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { bookId, chapter, language } = parsed.data;

  try {
    const reading = await checkReading(supabase, reader.id, { bookId, chapter, wholeBook: false });
    const find = async () => must(await supabase.from("podcasts").select("id, language, lines")
      .match({ book_id: bookId, chapter_position: chapter, language }).or(`user_id.eq.${reader.id},user_id.is.null`).order("user_id", { nullsFirst: true }).limit(1).maybeSingle()) as Podcast | null;
    const saved = await find();
    if (saved) return Response.json(saved);
    if (!sarvamIsReady()) throw new SarvamError("setup");
    if ((must(await supabase.rpc("podcasts_left")) as number) < 1) throw new BeeProblem(429, FULL);

    const spend = async () => {
      if ((must(await supabase.rpc("use_ai_allowance")) as number) < 0) throw new BeeProblem(429, "BookieBee has done all it can today. Come back tomorrow.");
    };
    const [profile, about] = await Promise.all([
      supabase.from("profiles").select("level").eq("id", reader.id).maybeSingle(),
      supabase.from("chapters").select("title, paragraphs").eq("book_id", bookId).eq("position", chapter).maybeSingle(),
    ]);
    const level = profile.data?.level === "experienced" ? "experienced" : "beginner";
    const guide = await getGuide(supabase, reader.id, { bookId, chapter, language }, reading, level, spend);
    await spend();
    const lines = await writeScript(supabase, { book: reading.book, chapterTitle: about.data?.title ?? "", paragraphs: about.data?.paragraphs ?? [], language, level, guide });
    const id = must(await supabase.rpc("create_podcast", { book: bookId, chapter, lang: language, script: lines })) as string | null;
    if (!id) throw new BeeProblem(429, FULL);
    // Two requests at once share one episode, so return the script that was saved.
    const made = await find();
    if (!made) throw new Error("The episode was not saved");
    return Response.json(made, { status: 201 });
  } catch (error) {
    return explain(error);
  }
}
