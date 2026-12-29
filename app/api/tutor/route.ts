import { checkReading } from "@/lib/bee/prepare";
import { MOST_TOKENS, sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { runTutor } from "@/lib/tutor/agent";
import { buildTutorMessages, type TutorPromptInput } from "@/lib/tutor/prompts";
import { bookPassages, chapterText, createSession, findSession, loadHistory, recordProgress, saveTurn, spendTutor } from "@/lib/tutor/session";
import { quizAsText, writeTutorQuiz } from "@/lib/tutor/quiz";
import { streamTutor } from "@/lib/tutor/stream";
import { tutorRequestSchema } from "@/lib/tutor/types";

/** A lesson with thinking and looking things up can take over a minute. */
export const maxDuration = 120;

/** Books with no plot to give away. */
const FACTUAL = new Set(["study", "history"]);

/** Teaches one turn of a lesson, as server-sent events: session, stage, text, tool or quiz, then done. A signed-in reader or guest. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to learn with Professor Bee.");
  const parsed = tutorRequestSchema.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Professor Bee didn't understand that. Check what you asked and try again.");
  const request = parsed.data;

  try {
    const earlier = request.sessionId ? await findSession(supabase, reader.id, request.sessionId) : null;
    if (request.sessionId && !earlier) return problem(404, "That lesson wasn't found.");
    // A lesson keeps the way it was started. The language can change with any question.
    const lesson = earlier ? { ...earlier, language: request.language } : { mode: request.mode, subject: request.subject, bookId: request.bookId ?? null, chapterPosition: request.chapterPosition ?? null, language: request.language };

    // Spoilers are stopped here: Professor Bee only sees chapters the reader has reached.
    let book: TutorPromptInput["book"];
    let lastChapter = 0;
    if (lesson.mode === "book") {
      if (!lesson.bookId) return problem(400, "Choose a book for this lesson.");
      const reading = await checkReading(supabase, reader.id, { bookId: lesson.bookId, chapter: lesson.chapterPosition ?? 0, wholeBook: false });
      lastChapter = reading.furthest;
      const unfinishedStory = !FACTUAL.has(reading.book.genre) && lastChapter < reading.book.chapter_count - 1;
      // Named, not numbered: a title page counts as a chapter here, but not to the reader.
      const { data } = await supabase.from("chapters").select("position, title").eq("book_id", lesson.bookId).in("position", [lesson.chapterPosition ?? lastChapter, lastChapter]);
      const titleOf = (position?: number | null) => (data as { position: number; title: string }[] | null)?.find((c) => c.position === position)?.title;
      book = { ...reading.book, chapterTitle: titleOf(lesson.chapterPosition), reached: titleOf(lastChapter) ?? `chapter ${lastChapter + 1}`, unfinishedStory };
    }
    const bookId = lesson.mode === "book" ? lesson.bookId : null;
    const search = bookId ? (query: string) => bookPassages(supabase, bookId, lastChapter, query) : undefined;

    if (!sarvamIsReady()) throw new SarvamError("setup");
    const [history, passages] = await Promise.all([
      earlier ? loadHistory(supabase, reader.id, earlier.id) : [],
      search ? request.quizCard ? chapterText(supabase, bookId!, Math.min(lesson.chapterPosition ?? lastChapter, lastChapter)) : search(request.message || lesson.subject) : undefined,
    ]);
    const messages = buildTutorMessages({ mode: lesson.mode, subject: lesson.subject, message: request.message, stage: request.stage, level: request.level, language: lesson.language, book, passages, history, think: request.think });

    if (!(await spendTutor(supabase, "tutor"))) return problem(429, "Professor Bee has taught all it can today. Come back tomorrow.");
    const session = { ...(earlier ?? (await createSession(supabase, lesson))), language: lesson.language };

    return streamTutor(httpRequest.signal, async (send, signal) => {
      send({ type: "session", sessionId: session.id });
      if (request.stage) send({ type: "stage", stage: request.stage });
      if (request.quizCard) {
        try {
          const quiz = await writeTutorQuiz(messages, lesson.language, signal);
          send({ type: "quiz", quiz });
          await saveTurn(supabase, session, { question: request.message, answer: quizAsText(quiz, lesson.language), stage: "quiz" });
          await recordProgress(supabase, reader.id, session.subject, request.level, true);
          return send({ type: "done", cut: false });
        } catch (error) {
          // Professor Bee can still ask one in words.
          if (signal.aborted || !(error instanceof SarvamError) || error.code !== "invalid") throw error;
        }
      }
      const { answer, cut } = await runTutor(
        { model: request.think ? "sarvam-105b" : "sarvam-105b-conversations", think: request.think, maxTokens: request.think ? MOST_TOKENS : lesson.language !== "en" ? 2000 : 1000, messages },
        signal,
        { bookPassages: search },
        {
          onText: (text) => send({ type: "text", text }),
          onTool: (tool) => send({ type: "tool", tool }),
        },
      );
      const taught = answer.trim().slice(0, 8000);
      if (!taught) throw new SarvamError("invalid");
      await saveTurn(supabase, session, { question: request.message, answer: taught, stage: request.stage ?? null });
      await recordProgress(supabase, reader.id, session.subject, request.level, request.stage === "quiz" && Boolean(request.message));
      send({ type: "done", cut });
    });
  } catch (error) {
    return explain(error);
  }
}
