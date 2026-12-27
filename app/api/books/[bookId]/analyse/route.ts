import { z } from "zod";
import { analyseBook } from "@/lib/bee/analyse";
import { isExtra } from "@/lib/books/extras";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";

export const maxDuration = 60;

const problem = (status: number, message: string) => Response.json({ message }, { status });

/** Suggests a genre once for each uploaded book. The reader can change it at any time. */
export async function POST(_request: Request, { params }: RouteContext<"/api/books/[bookId]/analyse">) {
  const { bookId } = await params;
  if (!z.uuid().safeParse(bookId).success) return problem(404, "We couldn't find that book.");
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in first.");

  const { data: book, error } = await supabase.from("books").select("title, author, genre, analysis_status").eq("id", bookId).eq("owner_id", reader.id).maybeSingle();
  if (error) return problem(500, "Something went wrong. Try again.");
  if (!book) return problem(404, "We couldn't find that book.");
  if (book.analysis_status !== "pending") return Response.json({ genre: book.genre, changed: false });
  if (!sarvamIsReady()) return problem(503, new SarvamError("setup").message);

  const [titles, first] = await Promise.all([
    supabase.from("chapters").select("title").eq("book_id", bookId).order("position").limit(40),
    supabase.from("chapters").select("title, paragraphs").eq("book_id", bookId).order("position").limit(4),
  ]);
  if (titles.error || first.error) return problem(500, "Something went wrong. Try again.");
  // A copyright page says little about a book, so those are read last.
  const opening = [...first.data].sort((a, b) => Number(isExtra(a.title)) - Number(isExtra(b.title)));
  const left = await supabase.rpc("use_ai_allowance");
  if (left.error || left.data < 0) return problem(429, "BookieBee is resting until tomorrow.");

  // The reader may have chosen a genre while we were working. Only a pending book is changed.
  const save = (values: object) => supabase.from("books").update(values).eq("id", bookId).eq("analysis_status", "pending").select("genre").maybeSingle();
  try {
    const details = await analyseBook(book, titles.data.map((c) => c.title), opening.map((c) => c.paragraphs as string[]));
    const saved = await save({ ...details, analysis_status: "done" });
    if (saved.error) return problem(500, "Something went wrong. Try again.");
    return Response.json({ genre: saved.data?.genre ?? null, changed: Boolean(saved.data) });
  } catch (error) {
    // An unusable answer won't improve by asking again. Other problems are tried again next time.
    if (error instanceof SarvamError && error.code === "invalid") await save({ analysis_status: "failed" });
    if (!(error instanceof SarvamError)) console.error("Could not analyse the book", error);
    return problem(503, error instanceof SarvamError ? error.message : "Something went wrong. Try again.");
  }
}
