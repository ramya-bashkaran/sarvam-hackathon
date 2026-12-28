import { z } from "zod";
import { guardApi } from "@/lib/community/guard";
import { predictionCameTrue } from "@/lib/community/ai/judge";
import { spendCommunityLimit } from "@/lib/community/ai/limits";
import { BeeProblem, must } from "@/lib/bee/prepare";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 60;

const body = z.object({ id: z.uuid() });

/** Judges a waiting prediction once the reader has read the next chapter. */
export async function POST(request: Request) {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { id } = parsed.data;

  try {
    const waiting = must(await guarded.supabase.rpc("mystery_waiting", { p_id: id })) as
      { question: string; prediction: string; bookId: string; nextChapter: number } | null;
    if (!waiting) throw new BeeProblem(409, "Read the next chapter first. Then BookieBee can see if your prediction came true.");
    if (!sarvamIsReady()) throw new SarvamError("setup");

    const chapter = must(await guarded.supabase.from("chapters").select("paragraphs").eq("book_id", waiting.bookId).eq("position", waiting.nextChapter).maybeSingle()) as
      { paragraphs: string[] } | null;
    if (!chapter) throw new BeeProblem(404, "We couldn't find that chapter.");
    if (!(await spendCommunityLimit(guarded.supabase, "community_ai_mystery"))) throw new BeeProblem(429, "BookieBee has done all it can today. Come back tomorrow.");

    const accepted = await predictionCameTrue(waiting.question, waiting.prediction, chapter.paragraphs.join("\n"));
    const settled = await createAdminClient().rpc("mystery_settle", { p_user: guarded.reader.id, p_id: id, p_accepted: accepted });
    if (settled.error) throw new Error(settled.error.message);
    return Response.json(settled.data);
  } catch (error) {
    return explain(error);
  }
}
