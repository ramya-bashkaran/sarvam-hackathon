import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "@/lib/must";
import { MOST_TOKENS, type ChatRequest } from "@/lib/sarvam/client";
import { nearPassages, readQuestion, type NearPassage } from "@/lib/search/meaning";
import { aroundFocus, budgetFor, keywords, numberPassages, type Passage } from "./context";
import { buildMessages } from "./prompts";
import type { BeeMessage, BeeRequest, Source } from "./types";

export class BeeProblem extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export interface Prepared {
  chat: ChatRequest;
  sources: Source[];
  /** True when the chapter was too long to send whole. */
  partial: boolean;
  /** The chapter, as far as it was sent. */
  read: string[];
  /** Whether BookieBee may search again for this kind of request. */
  canLook: boolean;
  /** Searches the book again, up to the same chapter, and leaves out what BookieBee has already seen. */
  look: (words: string) => Promise<{ sources: Source[]; text: string }>;
}

export { must };

export interface Reading {
  furthest: number;
  book: { title: string; author: string; genre: string; chapter_count: number };
}

/** Checks the reader has this book and has reached this chapter. This is where spoilers are stopped. */
export async function checkReading(supabase: SupabaseClient, readerId: string, request: Pick<BeeRequest, "bookId" | "chapter" | "wholeBook">): Promise<Reading> {
  const entry = must(
    await supabase.from("library_entries").select("furthest_chapter, books(title, author, genre, chapter_count)")
      .eq("user_id", readerId).eq("book_id", request.bookId).maybeSingle(),
  ) as { furthest_chapter: number; books: Reading["book"] | null } | null;
  if (!entry?.books) throw new BeeProblem(404, "This book isn't in your library.");
  if (request.chapter > entry.furthest_chapter && !request.wholeBook) {
    throw new BeeProblem(409, "You haven't reached that chapter yet, so BookieBee won't spoil it.");
  }
  return { furthest: entry.furthest_chapter, book: entry.books };
}

/** Passages close in meaning to a question. A nice extra: when it's slow or fails, the words alone still find passages. */
async function related(supabase: SupabaseClient, question: string, book: string): Promise<NearPassage[]> {
  try {
    const meaning = await readQuestion(supabase, question.slice(0, 2000), AbortSignal.timeout(2500));
    return meaning ? await nearPassages(supabase, meaning, book, 4) : [];
  } catch (error) {
    console.error("BookieBee looked by words only", (error as Error).message);
    return [];
  }
}

/** Collects only what BookieBee may see, then writes the prompt. Search by meaning needs a signed-in reader, so WhatsApp asks for words only. */
export async function prepareChat(
  supabase: SupabaseClient, readerId: string, request: BeeRequest, reading: Reading, level: "beginner" | "experienced", wordsOnly = false,
): Promise<Prepared> {
  const lastChapter = request.wholeBook ? reading.book.chapter_count - 1 : reading.furthest;
  const summary = request.action === "summarise";
  const asked = `${request.question} ${request.quote}`.trim();

  /** Passages that match by words or by meaning. The chapter limit is checked here too, not only in the database. */
  async function search(text: string): Promise<Passage[]> {
    const words = keywords(text);
    const [foundRows, near] = await Promise.all([
      words.length ? supabase.rpc("find_passages", { book: request.bookId, words, last_chapter: lastChapter, max_results: 8 }) : { data: [], error: null },
      wordsOnly ? [] : related(supabase, text, request.bookId),
    ]);
    const found = (must(foundRows) ?? []) as { chapter_position: number; paragraph: number; content: string }[];
    const alone = found.filter((p) => !near.some((n) => n.chapter_position === p.chapter_position && p.paragraph >= n.paragraph && p.paragraph <= n.last_paragraph));
    return [...alone, ...near].filter((p) => p.chapter_position <= lastChapter)
      .map((p) => ({ chapter: p.chapter_position, paragraph: p.paragraph, text: p.content }))
      .sort((a, b) => a.chapter - b.chapter || a.paragraph - b.paragraph);
  }

  const [chapterRow, matches, historyRows] = await Promise.all([
    supabase.from("chapters").select("title, paragraphs").eq("book_id", request.bookId).eq("position", request.chapter).maybeSingle(),
    summary ? [] : search(asked),
    request.action === "ask"
      ? supabase.from("bee_messages").select("role, content").eq("user_id", readerId).eq("book_id", request.bookId)
          .eq("chapter_position", request.chapter).order("id", { ascending: false }).limit(6)
      : { data: [], error: null },
  ]);
  const chapter = must(chapterRow) as { title: string; paragraphs: string[] } | null;
  if (!chapter) throw new BeeProblem(404, "We couldn't find that chapter.");
  const history = ((must(historyRows) ?? []) as Pick<BeeMessage, "role" | "content">[]).reverse();

  const sample = chapter.paragraphs.slice(0, 20).join(" ").slice(0, 4000);
  const { from, to } = aroundFocus(chapter.paragraphs, summary ? 0 : request.paragraph, budgetFor(sample, summary ? "chapter" : "chat"));
  const current: Passage[] = chapter.paragraphs.slice(from, to).map((text, i) => ({ chapter: request.chapter, paragraph: from + i, text }));
  const seen = new Set<string>();
  /** Leaves out the open chapter, which is sent already, and anything found before. */
  const fresh = (passages: Passage[]) => passages.filter((p) => {
    const key = `${p.chapter}:${p.paragraph}`;
    if (seen.has(key) || (p.chapter === request.chapter && p.paragraph >= from && p.paragraph < to)) return false;
    seen.add(key);
    return true;
  });
  const { sources, text } = numberPassages([...fresh(matches), ...current]);
  let numbered = sources.length;
  const canLook = !wordsOnly && (request.action === "ask" || request.action === "explain");

  return {
    sources,
    partial: summary && to < chapter.paragraphs.length,
    read: current.map((p) => p.text),
    canLook,
    look: async (again) => {
      const more = numberPassages(fresh(await search(again.slice(0, 300))), numbered);
      numbered += more.sources.length;
      return more;
    },
    chat: {
      model: summary || request.think ? "sarvam-105b" : "sarvam-105b-conversations",
      think: request.think,
      maxTokens: request.think ? MOST_TOKENS : request.language !== "en" ? 2000 : 1000,
      messages: buildMessages({ request, book: reading.book, chapterTitle: chapter.title, lastChapter, level, passages: text, history, canLook }),
    },
  };
}
