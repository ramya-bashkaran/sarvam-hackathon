import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { writePairs, writePuzzle } from "@/lib/games/content";
import { makeLadder } from "@/lib/games/ladder";
import { deal } from "@/lib/games/memory";
import { startRequest, type Setup, type Started } from "@/lib/games/types";
import { FOUR_LETTER_WORDS, wordsInText } from "@/lib/games/words";
import { callAsServer } from "@/lib/play/server";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 120;

/** Sets up a game and keeps its solution. The browser gets only what it needs to play. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to play.");
  const parsed = startRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { game, bookId, chapter } = parsed.data;

  try {
    if (game !== "ladder" && (bookId === undefined || chapter === undefined)) {
      throw new BeeProblem(400, "Add a book to your library to play this one.");
    }
    let text: { book: Awaited<ReturnType<typeof checkReading>>["book"]; title: string; paragraphs: string[] } | null = null;
    if (bookId !== undefined && chapter !== undefined) {
      // Only chapters the reader has reached, so a game can't give the story away.
      const reading = await checkReading(supabase, reader.id, { bookId, chapter, wholeBook: false });
      const row = must(await supabase.from("chapters").select("title, paragraphs").eq("book_id", bookId).eq("position", chapter).maybeSingle()) as
        { title: string; paragraphs: string[] } | null;
      if (!row) throw new BeeProblem(404, "We couldn't find that chapter.");
      text = { book: reading.book, ...row };
    }

    let started: Setup;
    let answer: Record<string, unknown>;
    if (game === "ladder") {
      const ladder = makeLadder(FOUR_LETTER_WORDS, text ? wordsInText(text.paragraphs) : []);
      if (!ladder) throw new Error("No ladder could be made");
      answer = { start: ladder.start, end: ladder.end };
      started = { game, start: ladder.start, end: ladder.end, steps: ladder.steps };
    } else {
      if (!text) throw new BeeProblem(400, "Add a book to your library to play this one.");
      if (!sarvamIsReady()) throw new SarvamError("setup");
      if ((must(await supabase.rpc("use_ai_allowance")) as number) < 0) throw new BeeProblem(429, "BookieBee has done all it can today. Try Word Ladder, which needs no AI, or come back tomorrow.");
      if (game === "memory") {
        const dealt = deal(await writePairs(text));
        answer = { pairOf: dealt.pairOf };
        started = { game, cards: dealt.cards };
      } else {
        const puzzle = await writePuzzle(text);
        answer = { word: puzzle.word, clues: puzzle.clues };
        started = { game, length: puzzle.word.length, clue: puzzle.clues[0], clues: puzzle.clues.length };
      }
    }
    const session = await callAsServer<string>("game_start", { reader: reader.id, kind: game, answer });
    return Response.json({ ...started, session } as Started);
  } catch (error) {
    return explain(error);
  }
}
