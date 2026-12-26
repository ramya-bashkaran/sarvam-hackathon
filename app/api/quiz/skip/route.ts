import { RULES } from "@/lib/play/rules";
import { callAsServer } from "@/lib/play/server";
import { skipRequest } from "@/lib/quiz/types";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

/** Skips one chapter's quiz. A book allows only a few skips, and the database counts them. */
export async function POST(httpRequest: Request) {
  const { reader } = await getReader();
  if (!reader) return problem(401, "Sign in to skip a quiz.");
  const parsed = skipRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");

  try {
    const skipsLeft = await callAsServer<number>("quiz_skip", {
      reader: reader.id, book: parsed.data.bookId, chapter: parsed.data.chapter, max_skips: RULES.skipsPerBook,
    });
    return Response.json({ skipsLeft });
  } catch (error) {
    return explain(error);
  }
}
