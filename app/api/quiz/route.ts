import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { canTakeQuiz } from "@/lib/play/rules";
import { callAsServer, getPlayState, LOCKED } from "@/lib/play/server";
import { writeQuiz } from "@/lib/quiz/generate";
import { quizRequest, type Quiz, type QuizOffer } from "@/lib/quiz/types";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 180;

/** Opens the quiz for a chapter: the one already made, or a new one written from the chapter. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to take a quiz.");
  const parsed = quizRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { bookId, chapter, language } = parsed.data;

  try {
    const reading = await checkReading(supabase, reader.id, { bookId, chapter, wholeBook: false });
    if (!canTakeQuiz(await getPlayState(supabase))) throw new BeeProblem(423, LOCKED);

    const find = async () => must(await supabase.from("quizzes").select("id, language, questions")
      .match({ user_id: reader.id, book_id: bookId, chapter_position: chapter, language }).maybeSingle()) as Quiz | null;
    let quiz = await find();
    if (!quiz) {
      if (!sarvamIsReady()) throw new SarvamError("setup");
      if ((must(await supabase.rpc("use_ai_allowance")) as number) < 0) throw new BeeProblem(429, "BookieBee has done all it can today. Come back tomorrow.");
      const [profile, about] = await Promise.all([
        supabase.from("profiles").select("level").eq("id", reader.id).maybeSingle(),
        supabase.from("chapters").select("title, paragraphs").eq("book_id", bookId).eq("position", chapter).maybeSingle(),
      ]);
      const text = must(about) as { title: string; paragraphs: string[] } | null;
      if (!text) throw new BeeProblem(404, "We couldn't find that chapter.");
      const level = profile.data?.level === "experienced" ? "experienced" : "beginner";
      const { questions, answers } = await writeQuiz({ book: reading.book, title: text.title, paragraphs: text.paragraphs, language, level });
      await callAsServer("quiz_save", { reader: reader.id, book: bookId, chapter, lang: language, items: questions, answers });
      // Two requests at once share one quiz, so return the one that was saved.
      quiz = await find();
      if (!quiz) throw new Error("The quiz was not saved");
    }
    const tried = must(await supabase.from("quiz_progress").select("attempts")
      .match({ user_id: reader.id, book_id: bookId, chapter_position: chapter }).maybeSingle()) as { attempts: number } | null;
    const offer: QuizOffer = { ...quiz, attempts: tried?.attempts ?? 0 };
    return Response.json(offer);
  } catch (error) {
    return explain(error);
  }
}
