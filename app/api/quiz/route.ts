import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { isExtra } from "@/lib/books/extras";
import type { PlayStatus } from "@/lib/play/types";
import { nextDifficulty, quizRequest, type Answered, type Difficulty, type Question, type Quiz } from "@/lib/quiz/types";
import { writeQuiz } from "@/lib/quiz/write";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 130;

interface SetRow {
  id: string;
  difficulty: Difficulty;
  questions: Question[];
  quizzes: { id: string; finished_at: string | null; quiz_answers: Answered[] }[];
}

/** Opens the quiz for a chapter. Questions are written once, then kept. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to take a quiz.");
  const parsed = quizRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { bookId, chapter, language, fresh } = parsed.data;

  try {
    const reading = await checkReading(supabase, reader.id, { bookId, chapter, wholeBook: false });
    const sets = must(await supabase.from("quiz_sets").select("id, difficulty, questions, quizzes(id, finished_at, quiz_answers(question, choice, answer, correct, why, paragraph))")
      .match({ book_id: bookId, chapter_position: chapter, language }).order("created_at")) as unknown as SetRow[];

    const show = (set: SetRow, id: string): Quiz => ({ id, language, difficulty: set.difficulty, questions: set.questions, answers: set.quizzes[0]?.quiz_answers ?? [] });
    const open = async (set: Pick<SetRow, "id" | "difficulty" | "questions">) =>
      Response.json(show({ ...set, quizzes: [] }, must(await supabase.rpc("start_quiz", { quiz_set: set.id })) as string));

    const unfinished = sets.find((s) => s.quizzes[0] && !s.quizzes[0].finished_at);
    if (unfinished) return Response.json(show(unfinished, unfinished.quizzes[0].id));
    const taken = sets.findLast((s) => s.quizzes[0]);
    if (taken && !fresh) return Response.json(show(taken, taken.quizzes[0].id));
    const waiting = sets.find((s) => !s.quizzes[0]);
    if (waiting) return await open(waiting);

    const status = must(await supabase.rpc("play_status")) as PlayStatus;
    if (status.lives < 1) throw new BeeProblem(409, "You're out of lives for now, so new quizzes are waiting. You can still read, talk to BookieBee and keep cards.");
    const about = must(await supabase.from("chapters").select("title, paragraphs").eq("book_id", bookId).eq("position", chapter).maybeSingle()) as { title: string; paragraphs: string[] } | null;
    if (!about) throw new BeeProblem(404, "We couldn't find that chapter.");
    if (isExtra(about.title) || about.paragraphs.join(" ").length < 400) throw new BeeProblem(409, "This part is too short for a quiz. Try the next chapter.");
    if (!sarvamIsReady()) throw new SarvamError("setup");

    const [profile, past] = await Promise.all([
      supabase.from("profiles").select("level").eq("id", reader.id).maybeSingle(),
      supabase.from("quizzes").select("score, quiz_sets(difficulty, questions)").eq("user_id", reader.id).not("finished_at", "is", null).order("finished_at", { ascending: false }).limit(3),
    ]);
    const recent = ((past.data ?? []) as unknown as { score: number; quiz_sets: Pick<SetRow, "difficulty" | "questions"> }[])
      .map((q) => ({ difficulty: q.quiz_sets.difficulty, share: q.score / q.quiz_sets.questions.length }));
    const difficulty = nextDifficulty(profile.data?.level === "experienced" ? "experienced" : "beginner", recent);

    if ((must(await supabase.rpc("use_ai_allowance")) as number) < 0) throw new BeeProblem(429, "BookieBee has done all it can today. Come back tomorrow.");
    const { questions, keys } = await writeQuiz(supabase, { book: reading.book, chapter: about, language, difficulty, before: sets.flatMap((s) => s.questions.map((q) => q.question)) });
    const id = must(await supabase.rpc("create_quiz_set", { book: bookId, chapter, lang: language, level: difficulty, questions, keys })) as string | null;
    if (!id) throw new BeeProblem(409, "You've taken every quiz for this chapter. The next chapter has new ones.");
    return await open({ id, difficulty, questions });
  } catch (error) {
    return explain(error);
  }
}
