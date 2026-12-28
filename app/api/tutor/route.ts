import { checkReading } from "@/lib/bee/prepare";
import { MOST_TOKENS, sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { runTutor } from "@/lib/tutor/agent";
import { buildTutorMessages, type TutorPromptInput } from "@/lib/tutor/prompts";
import { bookPassages, createSession, findSession, loadHistory, recordProgress, saveTurn, spendTutor } from "@/lib/tutor/session";
import { streamTutor } from "@/lib/tutor/stream";
import { tutorRequestSchema } from "@/lib/tutor/types";

/** A lesson with searches and thinking can take over a minute. */
export const maxDuration = 120;

/** Books with no plot to give away. */
const FACTUAL = new Set(["study", "history"]);

/** Teaches one turn of a lesson, as server-sent events: session, stage, text, tool, sources, then done. A signed-in reader or guest. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to learn with Professor Bee.");
  const parsed = tutorRequestSchema.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Professor Bee didn't understand that. Check what you asked and try again.");
  const request = parsed.data;

  try {
    const earlier = request.sessionId ? await findSession(supabase, reader.id, request.sessionId) : null;
    if (request.sessionId && !earlier) return problem(404, "That lesson wasn't found.");
    // A lesson keeps the way it was started. Only the next question changes.
    const lesson = earlier ?? { mode: request.mode, subject: request.subject, bookId: request.bookId ?? null, chapterPosition: request.chapterPosition ?? null, language: request.language };

    // Spoilers are stopped here: Professor Bee only sees chapters the reader has reached.
    let book: TutorPromptInput["book"];
    let lastChapter = 0;
    let unfinishedStory = false;
    if (lesson.mode === "book") {
      if (!lesson.bookId) return problem(400, "Choose a book for this lesson.");
      const reading = await checkReading(supabase, reader.id, { bookId: lesson.bookId, chapter: lesson.chapterPosition ?? 0, wholeBook: false });
      lastChapter = reading.furthest;
      // The web gives endings away, so there is no web search for a story the reader hasn't finished.
      unfinishedStory = !FACTUAL.has(reading.book.genre) && lastChapter < reading.book.chapter_count - 1;
      const chapter = lesson.chapterPosition == null
        ? null
        : (await supabase.from("chapters").select("title").eq("book_id", lesson.bookId).eq("position", lesson.chapterPosition).maybeSingle()).data as { title: string } | null;
      book = { ...reading.book, chapterTitle: chapter?.title, reached: lastChapter + 1, unfinishedStory };
    }
    const bookId = lesson.mode === "book" ? lesson.bookId : null;
    const search = bookId ? (query: string) => bookPassages(supabase, bookId, lastChapter, query) : undefined;

    if (!sarvamIsReady()) throw new SarvamError("setup");
    const [history, passages] = await Promise.all([
      earlier ? loadHistory(supabase, reader.id, earlier.id) : [],
      search ? search(request.message || lesson.subject) : undefined,
    ]);
    const messages = buildTutorMessages({ mode: lesson.mode, subject: lesson.subject, message: request.message, stage: request.stage, level: request.level, language: lesson.language, book, passages, history, think: request.think });

    if (!(await spendTutor(supabase, "tutor"))) return problem(429, "Professor Bee has taught all it can today. Come back tomorrow.");
    const session = earlier ?? (await createSession(supabase, lesson));

    return streamTutor(httpRequest.signal, async (send, signal) => {
      send({ type: "session", sessionId: session.id });
      if (request.stage) send({ type: "stage", stage: request.stage });
      const { answer, cut, sources } = await runTutor(
        { model: request.think ? "sarvam-105b" : "sarvam-105b-conversations", think: request.think, maxTokens: request.think ? MOST_TOKENS : lesson.language === "ta" ? 2000 : 1000, messages },
        signal,
        { bookPassages: search, noWeb: unfinishedStory },
        {
          onText: (text) => send({ type: "text", text }),
          onTool: (tool) => send({ type: "tool", tool }),
          onSources: (found) => send({ type: "sources", sources: found }),
        },
      );
      const taught = answer.trim().slice(0, 8000);
      if (!taught) throw new SarvamError("invalid");
      await saveTurn(supabase, session, { question: request.message, answer: taught, stage: request.stage ?? null, sources });
      await recordProgress(supabase, reader.id, session.subject, request.level, request.stage === "quiz" && Boolean(request.message));
      send({ type: "done", cut });
    });
  } catch (error) {
    return explain(error);
  }
}
