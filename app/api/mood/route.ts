import { z } from "zod";
import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { MOOD_MEANINGS, MOODS, moodsFrom, sceneText, scenesOf, type Scene } from "@/lib/mood";
import { decide, type Question } from "@/lib/sarvam/decide";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 60;

const request = z.object({ bookId: z.uuid(), chapter: z.int().min(0).max(599) });
const saved = z.array(z.object({ from: z.number(), mood: z.enum(MOODS).nullable() }));

/** The mood of each scene in a chapter. Asked once, then reused. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to read.");
  const parsed = request.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { bookId, chapter } = parsed.data;

  try {
    const reading = await checkReading(supabase, reader.id, { bookId, chapter, wholeBook: false });
    if (reading.book.genre === "study") return Response.json({ scenes: [] });
    const row = must(await supabase.from("chapters").select("paragraphs").eq("book_id", bookId).eq("position", chapter).maybeSingle()) as { paragraphs: string[] } | null;
    const paragraphs = row?.paragraphs ?? [];
    if (!paragraphs.length) return Response.json({ scenes: [] });
    const key = { book_id: bookId, chapter_position: chapter, paragraphs: paragraphs.length };
    const found = must(await supabase.from("chapter_moods").select("scenes").match(key).order("user_id", { nullsFirst: true }).limit(1).maybeSingle()) as { scenes: unknown } | null;
    if (found) return Response.json({ scenes: saved.catch([]).parse(found.scenes) });

    if (!must(await supabase.rpc("claim_decision"))) throw new BeeProblem(429, "No more scene colours today.");
    const starts = scenesOf(paragraphs);
    const questions = Object.fromEntries(starts.map((_, i): [string, Question] => [
      `scene_${i + 1}`, { type: "choice", instructions: `What does Scene ${i + 1} of this book make a reader feel?`, criteria: MOOD_MEANINGS },
    ]));
    const answers = await decide(sceneText(paragraphs, starts), questions);
    const scenes: Scene[] = moodsFrom(starts, starts.map((_, i) => answers[`scene_${i + 1}`]));
    const { error } = await supabase.from("chapter_moods").insert({ ...key, scenes });
    if (error && error.code !== "23505") console.error("Could not save scene colours", error.message);
    return Response.json({ scenes });
  } catch (error) {
    return explain(error);
  }
}
