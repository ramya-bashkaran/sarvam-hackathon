import { BeeProblem } from "@/lib/bee/prepare";
import { canTakeQuiz, quizXp, scoreQuiz } from "@/lib/play/rules";
import { callAsServer, getPlayState, LOCKED } from "@/lib/play/server";
import { answerRequest, type QuizResult } from "@/lib/quiz/types";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

/** Grades a finished quiz against the key the browser never sees, then records the result. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to take a quiz.");
  const parsed = answerRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { quizId, answers } = parsed.data;

  try {
    if (!canTakeQuiz(await getPlayState(supabase))) throw new BeeProblem(423, LOCKED);
    const key = await callAsServer<{ answers: number[] }>("quiz_key", { reader: reader.id, quiz: quizId });
    if (answers.length !== key.answers.length) throw new BeeProblem(400, "Answer every question to finish the quiz.");

    const right = key.answers.map((correct, i) => answers[i] === correct);
    const score = scoreQuiz(right.filter(Boolean).length, right.length);
    const recorded = await callAsServer<{ first: boolean; xp: number }>("quiz_record", {
      reader: reader.id, quiz: quizId, correct: score.correct, total: score.total, low: score.low, xp: quizXp(score),
    });
    const play = await getPlayState(supabase);
    const result: QuizResult = {
      ...score, right, xpAdded: recorded.xp, firstAttempt: recorded.first,
      lives: play.lives, locked: play.locked, secondsLeft: play.secondsLeft,
    };
    return Response.json(result);
  } catch (error) {
    return explain(error);
  }
}
