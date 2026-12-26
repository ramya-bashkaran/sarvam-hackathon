import { z } from "zod";
import { BeeProblem, must } from "@/lib/bee/prepare";
import { MAX_REPLY, type RecallCard } from "@/lib/recall/types";
import { writeFeedback } from "@/lib/recall/write";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 60;
const body = z.object({ cardId: z.uuid(), reply: z.string().trim().min(1).max(MAX_REPLY) });

/** What BookieBee makes of how the reader would use the idea. */
export async function POST(httpRequest: Request, { params }: { params: Promise<{ recallId: string }> }) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to practise.");
  const id = z.uuid().safeParse((await params).recallId);
  const parsed = body.safeParse(await httpRequest.json().catch(() => null));
  if (!id.success || !parsed.success) return problem(400, "Write a sentence or two first.");
  const { cardId, reply } = parsed.data;
  try {
    const [recallRow, cardRow] = await Promise.all([
      supabase.from("recalls").select("situation, answered_at, feedback").eq("id", id.data).maybeSingle(),
      supabase.from("cards").select("id, name, idea, use_when, fails_when, my_example, language").eq("id", cardId).eq("user_id", reader.id).maybeSingle(),
    ]);
    const recall = must(recallRow) as { situation: string; answered_at: string | null; feedback: string | null } | null;
    const card = must(cardRow) as RecallCard | null;
    if (!recall?.answered_at || !card) throw new BeeProblem(404, "Pick a card first.");
    if (recall.feedback) return Response.json({ feedback: recall.feedback });
    if (!sarvamIsReady()) throw new SarvamError("setup");
    if ((must(await supabase.rpc("use_ai_allowance")) as number) < 0) throw new BeeProblem(429, "BookieBee has done all it can today. Come back tomorrow.");
    const feedback = await writeFeedback(card, recall.situation, reply);
    const { error } = await supabase.from("recalls").update({ reply, feedback }).eq("id", id.data);
    if (error) console.error("Could not save the feedback", error.message);
    return Response.json({ feedback });
  } catch (error) {
    return explain(error);
  }
}
