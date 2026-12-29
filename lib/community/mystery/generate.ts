import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BeeProblem } from "@/lib/bee/prepare";
import { isExtra } from "@/lib/books/extras";
import { spendCommunityLimit } from "@/lib/community/ai/limits";
import { shuffled } from "@/lib/games/puzzles";
import { must } from "@/lib/must";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildOrdering, buildWord } from "./build";
import { isWritten } from "./check";
import { MYSTERY_TYPES, pickDifficulty, pickType, type BuiltMystery, type MysteryChallenge, type MysteryDifficulty, type MysteryType } from "./types";
import { chapterText, isRepeat, readable, writeMystery } from "./write";
import { asLanguage } from "@/lib/languages";

interface Book { title: string; author: string; language: string; chapter_count: number }
interface Entry {
  book_id: string;
  furthest_chapter: number;
  books: Book;
}
interface Chapter { title: string; paragraphs: string[] }

const TRIES_PER_CHAPTER = 2;
const CHAPTERS_PER_BOOK = 3;
const BOOKS_TO_TRY = 4;
const RECENT = 8;

/** A challenge a model wrote, or null when it couldn't be made in a form that holds up. */
async function written(
  supabase: SupabaseClient, type: MysteryType, entry: Entry, chapter: Chapter, difficulty: MysteryDifficulty, recent: string[],
): Promise<BuiltMystery | null> {
  if (!isWritten(type) || !(await spendCommunityLimit(supabase, "community_ai_mystery"))) return null;
  const text = chapterText(chapter.paragraphs);
  for (let attempt = 1; attempt <= TRIES_PER_CHAPTER; attempt++) {
    try {
      const made = await writeMystery({ type, book: entry.books, chapterTitle: chapter.title, text, difficulty, language: asLanguage(entry.books.language) });
      if (!(await isRepeat(readable(made), recent))) return made;
    } catch (error) {
      console.error(`Mystery ${type} could not be written`, (error as Error).message);
      if (error instanceof SarvamError && (error.code === "setup" || error.code === "credits")) throw error;
    }
  }
  return null;
}

/** Opens today's challenge for the reader: writes it once from a chapter they have reached, and keeps it. */
export async function openMystery(supabase: SupabaseClient, readerId: string): Promise<MysteryChallenge> {
  const existing = must(await supabase.rpc("mystery_today")) as MysteryChallenge | null;
  if (existing) return existing;
  if (!sarvamIsReady()) throw new SarvamError("setup");

  const [entriesRow, profile, past] = await Promise.all([
    supabase.from("library_entries").select("book_id, furthest_chapter, books(title, author, language, chapter_count)").eq("user_id", readerId),
    supabase.from("profiles").select("level").eq("id", readerId).maybeSingle(),
    supabase.from("mystery_challenges").select("type, prompt, payload").eq("user_id", readerId).order("created_at", { ascending: false }).limit(RECENT),
  ]);
  const entries = ((must(entriesRow) ?? []) as unknown as Entry[]).filter((e) => e.books && e.books.chapter_count > 0);
  if (entries.length === 0) throw new BeeProblem(409, "Add a book to your library and read a little of it. Then come back for a mystery.");

  const history = (must(past) ?? []) as unknown as { type: MysteryType; prompt: string; payload: { clues?: string[] } }[];
  const recent = history.map((h) => readable({ prompt: h.prompt, payload: h.payload }));
  const seed = `${readerId}:${new Date().toISOString().slice(0, 10)}`;
  const difficulty = pickDifficulty(profile.data?.level === "experienced" ? "experienced" : "beginner", seed);

  for (const entry of shuffled(entries).slice(0, BOOKS_TO_TRY)) {
    // The latest chapter is the likeliest, and an earlier one keeps things varied.
    const positions = [...new Set([entry.furthest_chapter, ...shuffled(Array.from({ length: entry.furthest_chapter + 1 }, (_, i) => i))])].slice(0, CHAPTERS_PER_BOOK);
    for (const position of positions) {
      const chapter = must(await supabase.from("chapters").select("title, paragraphs").eq("book_id", entry.book_id).eq("position", position).maybeSingle()) as Chapter | null;
      if (!chapter || isExtra(chapter.title) || chapter.paragraphs.join(" ").length < 800) continue;

      const canPredict = position === entry.furthest_chapter && position + 1 < entry.books.chapter_count;
      const type = pickType(seed, MYSTERY_TYPES.filter((t) => t !== "prediction" || canPredict), history[0]?.type ?? null);
      const made =
        (await written(supabase, type, entry, chapter, difficulty, recent)) ??
        buildWord(chapter.paragraphs, difficulty) ??
        buildOrdering(chapter.paragraphs, difficulty);
      if (!made) continue;

      const { error } = await createAdminClient().rpc("mystery_create", {
        p_user: readerId, p_book: entry.book_id, p_chapter: position, p_type: made.type, p_difficulty: difficulty, p_kind: made.kind,
        p_prompt: made.prompt, p_payload: made.payload, p_answer: made.answer, p_variants: made.variants, p_hints: made.hints,
      });
      if (error) throw new Error(error.message);
      // If another tab got there first, nothing was saved, and today's challenge is the one already made.
      return must(await supabase.rpc("mystery_today")) as MysteryChallenge;
    }
  }
  throw new BeeProblem(409, "Read a little more of one of your books, then come back. The chapters you've reached are too short for a mystery.");
}
