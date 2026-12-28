import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { sarvamIsReady } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { problem } from "@/lib/talk/answer";
import { getGuide } from "@/lib/talk/guide";
import { talkRequest } from "@/lib/talk/types";

export const maxDuration = 120;

const prepareRequest = talkRequest.omit({ mode: true });
const done = () => new Response(null, { status: 204 });

/** Gets a chapter's opening question ready as the reader finishes it, so a talk can start at once. Nothing is shown when it fails: the talk tries again. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to talk to BookieBee.");
  const parsed = prepareRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  if (!sarvamIsReady()) return done();
  try {
    const reading = await checkReading(supabase, reader.id, { ...parsed.data, wholeBook: false });
    const profile = await supabase.from("profiles").select("level").eq("id", reader.id).maybeSingle();
    await getGuide(supabase, reader.id, parsed.data, reading, profile.data?.level === "experienced" ? "experienced" : "beginner", async () => {
      if ((must(await supabase.rpc("use_ai_allowance")) as number) < 0) throw new BeeProblem(429, "No allowance left");
    });
  } catch (error) {
    if (!(error instanceof BeeProblem)) console.error("Could not prepare a talk", (error as Error).message);
  }
  return done();
}
