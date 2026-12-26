import { z } from "zod";
import { voiceAddress } from "@/lib/sarvam/voice";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

const LIMITS: Record<string, [number, string]> = {
  missing: [404, "We couldn't find that conversation."],
  used: [409, "This call has ended. You can carry on by typing."],
  reader_limit: [429, "That's all the voice time for today. You can talk by typing."],
  shared_limit: [429, "Readora has used all its voice time for today. You can talk by typing."],
};

/**
 * Sarvam's browser package asks this route for its connection address.
 * The IDs in the path are ignored, so nobody can use our key for another agent.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/talk/[talkId]/connect/[...path]">) {
  const { talkId } = await params;
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to talk to BookieBee.");
  if (!z.uuid().safeParse(talkId).success) return problem(...LIMITS.missing);

  try {
    // Get the address first, so a call that can't connect doesn't use up the reader's allowance.
    const talk = await supabase.from("talks").select("voice_at").eq("id", talkId).eq("user_id", reader.id).maybeSingle();
    if (!talk.data) return problem(...LIMITS.missing);
    if (talk.data.voice_at) return problem(...LIMITS.used);
    const address = await voiceAddress();
    const claim = await supabase.rpc("claim_voice_call", { talk: talkId });
    if (claim.error) throw new Error(claim.error.message);
    if (claim.data !== "ok") return problem(...(LIMITS[claim.data] ?? LIMITS.missing));
    return Response.json(address, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return explain(error);
  }
}
