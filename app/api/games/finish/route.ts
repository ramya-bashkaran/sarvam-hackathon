import { BeeProblem } from "@/lib/bee/prepare";
import { sameWord } from "@/lib/games/guess";
import { checkLadder } from "@/lib/games/ladder";
import { allMatched } from "@/lib/games/memory";
import { finishRequest, type Finished } from "@/lib/games/types";
import { FOUR_LETTER_WORDS } from "@/lib/games/words";
import { RULES } from "@/lib/play/rules";
import { callAsServer, getPlayState } from "@/lib/play/server";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

const NOT_YET = "That isn't a win yet. Keep going.";

/** Checks the result against the solution kept on the server, then gives the reward once. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to play.");
  const parsed = finishRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const result = parsed.data;

  try {
    const key = await callAsServer<{ game: string; solution: Record<string, unknown> }>("game_key", { reader: reader.id, sid: result.session });
    if (key.game !== result.game) throw new BeeProblem(400, "That result doesn't belong to this game.");

    let won: boolean;
    if (result.game === "memory") {
      won = allMatched(key.solution.pairOf as number[], result.pairs);
    } else if (result.game === "guess") {
      won = sameWord(result.guess, key.solution.word as string);
    } else {
      const { start, end } = key.solution as { start: string; end: string };
      won = checkLadder(result.path, start, end, FOUR_LETTER_WORDS).ok;
    }
    if (!won) throw new BeeProblem(409, NOT_YET);

    const reward = await callAsServer<{ life: boolean; xp: number; capped: boolean }>("game_finish", {
      reader: reader.id, sid: result.session, min_seconds: RULES.gameMinSeconds[result.game], xp: RULES.gameXp,
    });
    const play = await getPlayState(supabase);
    const finished: Finished = { ...reward, lives: play.lives, locked: play.locked };
    return Response.json(finished);
  } catch (error) {
    return explain(error);
  }
}
