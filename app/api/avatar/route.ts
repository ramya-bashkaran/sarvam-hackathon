import { z } from "zod";
import { suggestTraits } from "@/lib/avatar/suggest";
import { BeeProblem, must } from "@/lib/bee/prepare";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 60;
const body = z.object({ description: z.string().trim().min(3).max(300) });

/** Suggests avatar choices from a description. Nothing is saved here, and the description isn't kept. */
export async function POST(request: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in first.");
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return problem(400, "Describe yourself in 3 to 300 characters.");
  try {
    if (!sarvamIsReady()) throw new SarvamError("setup");
    if ((must(await supabase.rpc("use_ai_allowance")) as number) < 0) throw new BeeProblem(429, "No more suggestions today. You can still choose each part yourself.");
    return Response.json(await suggestTraits(parsed.data.description));
  } catch (error) {
    return explain(error);
  }
}
