import { BeeProblem } from "@/lib/bee/prepare";
import { sameWord } from "@/lib/games/guess";
import { isStep } from "@/lib/games/ladder";
import { isMatch } from "@/lib/games/memory";
import { checkRequest, type Checked } from "@/lib/games/types";
import { FOUR_LETTER_WORDS } from "@/lib/games/words";
import { callAsServer } from "@/lib/play/server";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

/** Answers one move: do these two cards match, is this the word, is this a step. The solution stays here. */
export async function POST(httpRequest: Request) {
  const { reader } = await getReader();
  if (!reader) return problem(401, "Sign in to play.");
  const parsed = checkRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const move = parsed.data;

  try {
    const key = await callAsServer<{ game: string; solution: Record<string, unknown> }>("game_key", { reader: reader.id, sid: move.session });
    if (key.game !== move.game) throw new BeeProblem(400, "That move doesn't belong to this game.");

    let result: Checked;
    if (move.game === "memory") {
      result = { game: "memory", match: isMatch(key.solution.pairOf as number[], move.a, move.b) };
    } else if (move.game === "guess") {
      const { word, clues } = key.solution as { word: string; clues: string[] };
      const correct = sameWord(move.guess, word);
      result = { game: "guess", correct, clue: correct ? null : clues[move.clue + 1] ?? null };
    } else {
      const known = FOUR_LETTER_WORDS.has(move.word);
      const valid = isStep(move.from, move.word, FOUR_LETTER_WORDS);
      result = { game: "ladder", valid, reason: valid ? "" : known ? "Change exactly one letter." : "That isn't a word we know." };
    }
    return Response.json(result);
  } catch (error) {
    return explain(error);
  }
}
