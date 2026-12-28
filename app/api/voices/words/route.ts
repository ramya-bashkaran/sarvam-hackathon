import { randomInt } from "node:crypto";
import { must } from "@/lib/must";
import { pickWords } from "@/lib/loved/consent";
import { createAdminClient } from "@/lib/supabase/admin";
import { getReader } from "@/lib/supabase/server";
import { problem } from "@/lib/talk/answer";

/** Gives four new words to say with the consent. They work once, for ten minutes. */
export async function POST(httpRequest: Request) {
  const { reader } = await getReader();
  if (!reader) return problem(401, "Sign in first.");
  if (reader.isGuest) return problem(403, "Keep your library with an email or Google first, so you can always come back and delete the voice.");
  const language = (await httpRequest.json().catch(() => null))?.language === "ta" ? "ta" : "en";
  const words = pickWords(language, () => randomInt(1_000_000) / 1_000_000);
  try {
    must(await createAdminClient().rpc("set_voice_words", { reader: reader.id, chosen: words }));
  } catch (error) {
    console.error("Could not choose words for a voice", (error as Error).message);
    return problem(500, "We couldn't get ready to record. Try again.");
  }
  return Response.json({ words });
}
