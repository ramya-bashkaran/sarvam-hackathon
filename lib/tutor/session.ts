import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { keywords } from "@/lib/bee/context";
import { must } from "@/lib/must";
import {
  tutorMessageHistorySchema,
  type TutorLanguage,
  type TutorLevel,
  type TutorMessage,
  type TutorMessageHistoryItem,
  type TutorMode,
  type TutorSession,
  type TutorSource,
  type TutorStage,
} from "./types";

/** How many earlier lines Professor Bee remembers in one lesson. */
export const HISTORY_LINES = 12;
const MOST_LISTED = 20;
const MOST_LOADED = 200;

export type TutorSessionSummary = Omit<TutorSession, "userId">;
export type TutorLine = Omit<TutorMessage, "sessionId" | "userId">;

interface SessionRow {
  id: string;
  mode: TutorMode;
  subject: string;
  book_id: string | null;
  chapter_position: number | null;
  language: TutorLanguage;
  created_at: string;
  updated_at: string;
}
const SESSION_COLUMNS = "id, mode, subject, book_id, chapter_position, language, created_at, updated_at";

const toSession = (row: SessionRow): TutorSessionSummary => ({
  id: row.id,
  mode: row.mode,
  subject: row.subject,
  bookId: row.book_id,
  chapterPosition: row.chapter_position,
  language: row.language,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Counts one use of the tutor's daily limit. False when today's limit is used up. */
export async function spendTutor(supabase: SupabaseClient, what: "tutor" | "tutor_voice"): Promise<boolean> {
  return must(await supabase.rpc("claim_tutor", { what })) === true;
}

/** One of the reader's own lessons. Null when there is none, or it belongs to someone else. */
export async function findSession(supabase: SupabaseClient, readerId: string, id: string): Promise<TutorSessionSummary | null> {
  const row = must(await supabase.from("tutor_sessions").select(SESSION_COLUMNS).eq("id", id).eq("user_id", readerId).maybeSingle()) as SessionRow | null;
  return row && toSession(row);
}

export async function createSession(
  supabase: SupabaseClient,
  lesson: { mode: TutorMode; subject: string; bookId?: string | null; chapterPosition?: number | null; language: TutorLanguage },
): Promise<TutorSessionSummary> {
  const book = lesson.mode === "book" && lesson.bookId ? lesson.bookId : null;
  const row = must(
    await supabase.from("tutor_sessions")
      .insert({ mode: lesson.mode, subject: lesson.subject, book_id: book, chapter_position: book ? (lesson.chapterPosition ?? null) : null, language: lesson.language })
      .select(SESSION_COLUMNS).single(),
  ) as SessionRow;
  return toSession(row);
}

/** The latest lines of a lesson, oldest first. */
export async function loadHistory(supabase: SupabaseClient, readerId: string, sessionId: string): Promise<TutorMessageHistoryItem[]> {
  const rows = (must(
    await supabase.from("tutor_messages").select("role, stage, content, sources")
      .eq("session_id", sessionId).eq("user_id", readerId).order("created_at", { ascending: false }).limit(HISTORY_LINES),
  ) ?? []) as unknown[];
  return rows.flatMap((row) => {
    const line = tutorMessageHistorySchema.safeParse(row);
    return line.success ? [line.data] : [];
  }).reverse();
}

/** Saves what the reader asked and what Professor Bee answered, and moves the lesson to the top of the list. A failure is logged, since the reader has the answer already. */
export async function saveTurn(
  supabase: SupabaseClient,
  session: Pick<TutorSessionSummary, "id" | "subject" | "language">,
  turn: { question: string; answer: string; stage: TutorStage | null },
): Promise<void> {
  const kept = ({ error }: { error: { message: string } | null }) => error && console.error("Could not save Professor Bee's lesson", error.message);
  // Two statements, so the reader's line is always older than the answer.
  if (turn.question) kept(await supabase.from("tutor_messages").insert({ session_id: session.id, role: "reader", content: turn.question, sources: [] }));
  kept(await supabase.from("tutor_messages").insert({ session_id: session.id, role: "bee", stage: turn.stage, content: turn.answer, sources: [] }));
  kept(await supabase.from("tutor_sessions").update({ subject: session.subject, language: session.language }).eq("id", session.id));
}

/** Notes that the reader studied a topic, and counts a quiz answer. */
export async function recordProgress(supabase: SupabaseClient, readerId: string, topic: string, level: TutorLevel, quiz: boolean): Promise<void> {
  const kept = ({ error }: { error: { message: string } | null }) => error && console.error("Could not save tutor progress", error.message);
  const found = await supabase.from("tutor_progress").select("id, quizzes_taken").eq("user_id", readerId).eq("topic", topic).maybeSingle();
  if (found.error) return void kept(found);
  const row = found.data as { id: string; quizzes_taken: number } | null;
  if (!row) return void kept(await supabase.from("tutor_progress").insert({ topic, level, quizzes_taken: quiz ? 1 : 0 }));
  kept(await supabase.from("tutor_progress").update({ level, quizzes_taken: Math.min(row.quizzes_taken + (quiz ? 1 : 0), 10000) }).eq("id", row.id));
}

export async function listSessions(supabase: SupabaseClient, readerId: string): Promise<TutorSessionSummary[]> {
  const rows = (must(
    await supabase.from("tutor_sessions").select(SESSION_COLUMNS).eq("user_id", readerId).order("updated_at", { ascending: false }).limit(MOST_LISTED),
  ) ?? []) as SessionRow[];
  return rows.map(toSession);
}

/** Every line of one lesson, oldest first. */
export async function loadLines(supabase: SupabaseClient, readerId: string, sessionId: string): Promise<TutorLine[]> {
  const rows = (must(
    await supabase.from("tutor_messages").select("id, role, stage, content, sources, created_at")
      .eq("session_id", sessionId).eq("user_id", readerId).order("created_at", { ascending: true }).limit(MOST_LOADED),
  ) ?? []) as { id: string; role: TutorLine["role"]; stage: TutorStage | null; content: string; sources: TutorSource[]; created_at: string }[];
  return rows.map((row) => ({ id: row.id, role: row.role, stage: row.stage, content: row.content, sources: row.sources, createdAt: row.created_at }));
}

/** Clears one lesson and its lines. Says whether a lesson was there. */
export async function clearSession(supabase: SupabaseClient, readerId: string, sessionId: string): Promise<boolean> {
  const gone = must(await supabase.from("tutor_sessions").delete().eq("id", sessionId).eq("user_id", readerId).select("id")) as { id: string }[] | null;
  return Boolean(gone?.length);
}

/** How much of a chapter a quiz question is written from. */
const MOST_CHAPTER = 12_000;
/** A chapter's own text, for a quiz about it. The caller makes sure the reader has reached it. */
export async function chapterText(supabase: SupabaseClient, bookId: string, chapter: number): Promise<string> {
  const row = must(await supabase.from("chapters").select("paragraphs").eq("book_id", bookId).eq("position", chapter).maybeSingle()) as { paragraphs: string[] } | null;
  return row?.paragraphs.join("\n").slice(0, MOST_CHAPTER) ?? "";
}

/** Passages of the reader's book that match some words, only from chapters up to `lastChapter`, so nothing is spoiled. */
export async function bookPassages(supabase: SupabaseClient, bookId: string, lastChapter: number, query: string): Promise<string> {
  const words = keywords(query);
  if (!words.length) return "";
  const rows = (must(await supabase.rpc("find_passages", { book: bookId, words, last_chapter: lastChapter, max_results: 6 })) ?? []) as { chapter_position: number; paragraph: number; content: string }[];
  return rows
    .filter((p) => p.chapter_position <= lastChapter)
    .sort((a, b) => a.chapter_position - b.chapter_position || a.paragraph - b.paragraph)
    .map((p) => `[Chapter ${p.chapter_position + 1}] ${p.content.slice(0, 1200)}`)
    .join("\n\n");
}
