import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/groups/types";
import { today } from "@/lib/recall/types";
import { thisWeek, type Day } from "./report";

/** The reader's days, newest first. A year is enough for every streak and chart. */
export async function getDays(supabase: SupabaseClient, readerId: string): Promise<Day[]> {
  const { data, error } = await supabase.from("reader_days").select("day, seconds, active, xp").eq("user_id", readerId).gte("day", addDays(today(), -365)).order("day", { ascending: false });
  if (error) throw new Error(`Could not load the reading days: ${error.message}`);
  return data as Day[];
}

/** What was done this week, for the report. */
export async function getWeek(supabase: SupabaseClient, readerId: string, days: Day[]) {
  const week = thisWeek(days, today());
  const { data, error } = await supabase.from("xp_events").select("kind").eq("user_id", readerId).gte("day", week.start).in("kind", ["talk", "card", "quiz"]).limit(1000);
  if (error) throw new Error(`Could not load the week: ${error.message}`);
  const count = (kind: string) => data.filter((e) => e.kind === kind).length;
  return { ...week, talks: count("talk"), cards: count("card"), quizzes: count("quiz") };
}
