import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { makeHoney, makeReflex } from "@/lib/games/arcade";
import { makeLadder } from "@/lib/games/ladder";
import ladderWords from "@/lib/games/ladder-words.json";
import builderWords from "@/lib/games/builder-words.json";
import { makeBuilder, makeEquation, makeNumber } from "@/lib/games/numbers";
import { makeGuess, makeMatch } from "@/lib/games/puzzles";
import { gameRequest, ABOUT } from "@/lib/games/types";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { getWords } from "@/lib/words/write";

export const maxDuration = 100;

/** Sets up a new game. Word games use the reader's chapter, and their answers stay in the database. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to play.");
  const parsed = gameRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { kind, bookId, chapter, language } = parsed.data;

  try {
    let puzzle: unknown;
    let key: unknown = null;
    let from = {};
    if (ABOUT[kind].words) {
      if (!bookId || chapter === undefined) throw new BeeProblem(400, "Pick a book first. This game uses words from what you've read.");
      const reading = await checkReading(supabase, reader.id, { bookId, chapter, wholeBook: false });
      const words = await getWords(supabase, { bookId, chapter, language }, reading);
      if (kind === "guess") ({ puzzle, answers: key } = makeGuess(words));
      else puzzle = makeMatch(words);
      from = { book: bookId, chapter, lang: language };
    } else {
      const { data } = await supabase.from("profiles").select("level").eq("id", reader.id).maybeSingle();
      const hard = data?.level === "experienced";
      if (kind === "number") ({ puzzle, key } = makeNumber(hard));
      else if (kind === "equation") ({ puzzle, key } = makeEquation(hard));
      else if (kind === "builder") ({ puzzle, key } = makeBuilder({ common: builderWords.common.split(" "), rest: builderWords.rest.split(" ") }, hard));
      else if (kind === "honey") ({ puzzle } = makeHoney());
      else if (kind === "reflex") ({ puzzle } = makeReflex());
      else puzzle = makeLadder(ladderWords.common.split(" "), hard ? 5 : 3);
    }
    const id = must(await supabase.rpc("create_game", { what: kind, puzzle, key, ...from })) as string | null;
    if (!id) throw new BeeProblem(429, "That's a lot of games for one day. Come back tomorrow.");
    return Response.json({ id, kind, puzzle, language: ABOUT[kind].words ? language : null });
  } catch (error) {
    return explain(error);
  }
}
