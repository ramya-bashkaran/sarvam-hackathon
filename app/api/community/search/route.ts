import { guardApi } from "@/lib/community/guard";
import { guessGenre } from "@/lib/community/ai/genre";
import { spendCommunityLimit } from "@/lib/community/ai/limits";
import { GENRE_GUESS_AT, genreFromWord, parseSearch, type SearchItem } from "@/lib/community/search";
import { sarvamIsReady } from "@/lib/sarvam/client";
import { problem } from "@/lib/talk/answer";

const PAGE = 20;

/** Finds clubs, rooms, book chats and competitions the reader may open, by words and by genre. */
export async function GET(request: Request) {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  const search = parseSearch(new URL(request.url).searchParams);
  if (!search) return problem(400, "Something went wrong. Reload the page and try again.");

  // A genre word ("fantasy") is a genre filter, not a title.
  let genre = search.genre ?? null;
  let words = search.q || null;
  if (words && !genre) {
    const named = genreFromWord(words);
    if (named) {
      genre = named;
      words = null;
    }
  }

  const find = async (text: string | null, narrowTo: string | null) => {
    const { data, error } = await guarded.supabase.rpc("community_search", {
      p_query: text, p_genre: narrowTo, p_kinds: search.kinds ?? null, p_cursor: search.cursor, p_limit: PAGE,
    });
    if (error) {
      console.error("Community search error:", error.message);
      return null;
    }
    return data as { items: SearchItem[]; next: number | null };
  };

  const found = await find(words, genre);
  if (!found) return problem(502, "We couldn't search right now. Try again.");

  // When no title or name matches, one Prism call guesses a genre from the words. It has to be very sure, or the plain search stands.
  if (found.items.length === 0 && words && !genre && search.cursor === 0 && sarvamIsReady()) {
    try {
      if (await spendCommunityLimit(guarded.supabase, "community_ai_search")) {
        const guess = await guessGenre(words);
        if (guess && guess.probability >= GENRE_GUESS_AT) {
          const byGenre = await find(null, guess.genre);
          if (byGenre) return Response.json({ ...byGenre, genre: guess.genre, guessed: true });
        }
      }
    } catch (error) {
      console.error("Genre guess failed, keeping the plain search:", (error as Error).message);
    }
  }
  return Response.json({ ...found, genre, guessed: false });
}
