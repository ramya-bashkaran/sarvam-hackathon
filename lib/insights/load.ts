import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/groups/types";
import { today } from "@/lib/recall/types";
import { monday, strengths, thisWeek, type Day } from "./report";

/** The reader's days, newest first. A year is enough for every streak and chart. */
export async function getDays(supabase: SupabaseClient, readerId: string): Promise<Day[]> {
  const { data, error } = await supabase.from("reader_days").select("day, seconds, active, xp").eq("user_id", readerId).gte("day", addDays(today(), -365)).order("day", { ascending: false });
  if (error) throw new Error(`Could not load the reading days: ${error.message}`);
  return data as Day[];
}

/** What was done this week, for the report. The days can still be on their way. */
export async function getWeek(supabase: SupabaseClient, readerId: string, loading: Promise<Day[]>) {
  const now = today();
  const [days, { data, error }] = await Promise.all([loading, supabase.from("xp_events").select("kind").eq("user_id", readerId).gte("day", monday(now)).in("kind", ["talk", "card", "quiz"]).limit(1000)]);
  if (error) throw new Error(`Could not load the week: ${error.message}`);
  const count = (kind: string) => data.filter((e) => e.kind === kind).length;
  return { ...thisWeek(days, now), talks: count("talk"), cards: count("card"), quizzes: count("quiz") };
}

interface AnsweredQuiz { quiz_answers: { question: number; correct: boolean }[]; quiz_sets: { questions: { type: string }[]; books: { title: string } | null } | null }

/** What the reader gets right in their last 50 quizzes, and how many answers that is. */
export async function getStrengths(supabase: SupabaseClient, readerId: string) {
  const { data, error } = await supabase.from("quizzes").select("quiz_answers(question, correct), quiz_sets(questions, books(title))").eq("user_id", readerId).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(`Could not load the quizzes: ${error.message}`);
  const answers = (data as unknown as AnsweredQuiz[]).flatMap((q) => q.quiz_answers.map((a) => ({
    correct: a.correct, type: q.quiz_sets?.questions[a.question]?.type ?? "", book: q.quiz_sets?.books?.title ?? "A book you removed",
  })));
  return { ...strengths(answers), asked: answers.length, right: answers.filter((a) => a.correct).length };
}
