import { sarvamIsReady } from "@/lib/sarvam/client";
import { readBooks, readQuestion, readSaved, searchByMeaning } from "@/lib/search/meaning";
import { searchRequest, type Found, type SearchAnswer } from "@/lib/search/types";
import { searchByWords } from "@/lib/search/words";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 60;

/** Finds passages, notes and cards by what they mean. Without a question, it only makes a book ready to search. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to search.");
  const parsed = searchRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Write a few words about what you remember.");
  const { query, bookId = null } = parsed.data;

  let waiting = 0;
  let found: Found[] | null = null;
  try {
    if (sarvamIsReady()) {
      // Something that can't be read yet must not hide what can already be found.
      const [books] = await Promise.allSettled([readBooks(supabase, bookId), query ? readSaved(supabase) : null]);
      if (books.status === "fulfilled") waiting = books.value;
      else console.error("Could not make chapters ready to search", (books.reason as Error).message);
      if (query) {
        const meaning = await readQuestion(supabase, query);
        found = meaning ? await searchByMeaning(supabase, meaning, bookId) : null;
      }
    }
  } catch (error) {
    console.error("Searching by meaning failed", (error as Error).message);
  }

  try {
    const byWords = Boolean(query) && !found?.length;
    if (byWords) found = await searchByWords(supabase, reader.id, query!, bookId);
    return Response.json({ found: found ?? [], waiting, byWords } satisfies SearchAnswer);
  } catch (error) {
    return explain(error);
  }
}
