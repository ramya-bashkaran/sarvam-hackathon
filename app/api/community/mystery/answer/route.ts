import { z } from "zod";
import { guardApi } from "@/lib/community/guard";
import { spendCommunityLimit } from "@/lib/community/ai/limits";
import { sameAnswer } from "@/lib/community/ai/judge";
import type { MysteryChallenge } from "@/lib/community/mystery/types";
import { sarvamIsReady } from "@/lib/sarvam/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 60;

const body = z.object({ id: z.uuid(), answer: z.string().trim().min(1).max(1000) });

/** One answer. The database checks it against the private key. A free-text answer that doesn't match exactly goes to Sarvam to judge. */
export async function POST(request: Request) {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return problem(400, "Type an answer first.");
  const { id, answer } = parsed.data;

  try {
    const { data, error } = await guarded.supabase.rpc("mystery_answer", { p_id: id, p_answer: answer });
    if (error) {
      if (error.code === "P0002") return problem(404, "That challenge isn't available any more.");
      console.error("Mystery answer error:", error.message);
      return problem(502, "We couldn't check that answer. Try again.");
    }
    const result = data as MysteryChallenge;
    if (!result.judge) return Response.json(result);

    const admin = createAdminClient();
    const context = await admin.rpc("mystery_judge_context", { p_user: guarded.reader.id, p_id: id });
    if (context.error) throw new Error(context.error.message);
    const { question, expected } = (context.data ?? {}) as { question?: string; expected?: string };
    if (!question || !expected) return Response.json({ ...result, judge: false });

    // Without Sarvam, or past today's allowance, only an exact match counts.
    const accepted = sarvamIsReady() && (await spendCommunityLimit(guarded.supabase, "community_ai_mystery")) ? await sameAnswer(question, expected, answer) : false;
    const judged = await admin.rpc("mystery_judged", { p_user: guarded.reader.id, p_id: id, p_answer: answer, p_accepted: accepted });
    if (judged.error) throw new Error(judged.error.message);
    return Response.json(judged.data);
  } catch (error) {
    return explain(error);
  }
}
