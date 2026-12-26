import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BeeProblem } from "@/lib/bee/prepare";
import { createAdmin } from "@/lib/supabase/admin";
import { FRESH_STATE, type PlayState } from "./types";

interface Row {
  lives_left: number;
  is_locked: boolean;
  seconds_left: number;
  locked_book: string | null;
  locked_chapter: number | null;
  total_xp: number | string;
}

/** The reader's own lives, lock and XP. An expired lock is cleared by the database as it is read. */
export async function getPlayState(supabase: SupabaseClient): Promise<PlayState> {
  const { data, error } = await supabase.rpc("read_play_state");
  if (error) throw new Error(`Could not read lives: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as Row | undefined;
  if (!row) return FRESH_STATE;
  return {
    lives: row.lives_left, locked: row.is_locked, secondsLeft: row.seconds_left,
    lockedBook: row.locked_book, lockedChapter: row.locked_chapter, xp: Number(row.total_xp),
  };
}

export const LOCKED = "You're out of lives for now. Win one back in a game, or wait for the lock to end.";

/** What the database says when it turns something down, in words a reader can act on. */
const REFUSALS: Record<string, [number, string]> = {
  locked: [423, LOCKED],
  no_skips_left: [409, "You've used all your skips in this book. Take this quiz to go on."],
  chapter_not_found: [409, "You haven't reached that chapter yet."],
  quiz_not_found: [404, "We couldn't find that quiz."],
  game_not_found: [404, "That game has ended. Start a new one."],
  game_done: [409, "That game is already over. Start a new one."],
  too_fast: [429, "That was quick! Play the game through to win a life."],
  too_many_games: [429, "That's a lot of games for one hour. Take a short break and come back."],
};

/**
 * Calls a function that readers can't call themselves. Use it only after checking who is asking, and pass
 * that reader's id. The database turns down anything that doesn't fit, and this explains why.
 */
export async function callAsServer<T>(name: string, args: Record<string, unknown>): Promise<T> {
  let admin: SupabaseClient;
  try {
    admin = createAdmin();
  } catch (error) {
    console.error("The service key is missing", (error as Error).message);
    throw new BeeProblem(503, "Lives and XP aren't set up yet. The team needs to add the Supabase service key.");
  }
  const { data, error } = await admin.rpc(name, args);
  if (error) {
    const refusal = REFUSALS[error.message];
    if (refusal) throw new BeeProblem(refusal[0], refusal[1]);
    throw new Error(`${name} failed: ${error.message}`);
  }
  return data as T;
}
