import { z } from "zod";
import { checkReading, must } from "@/lib/bee/prepare";
import { WORD_COLUMNS, type WordReview } from "@/lib/recall/types";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { getWords } from "@/lib/words/write";
import { LANGUAGES } from "@/lib/languages";

export const maxDuration = 100;
const body = z.object({ bookId: z.uuid(), chapter: z.number().int().min(0).max(599), language: z.enum(LANGUAGES) });

/** Adds a chapter's words to the reader's flashcards. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to learn words.");
  const parsed = body.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { bookId, chapter, language } = parsed.data;
  try {
    const reading = await checkReading(supabase, reader.id, { bookId, chapter, wholeBook: false });
    await getWords(supabase, { bookId, chapter, language }, reading);
    must(await supabase.rpc("learn_words", { book: bookId, chapter, lang: language }));
    const words = must(await supabase.from("reviews").select(WORD_COLUMNS).match({ book_id: bookId, chapter_position: chapter, language }).order("created_at").limit(12)) as WordReview[];
    return Response.json({ words });
  } catch (error) {
    return explain(error);
  }
}
