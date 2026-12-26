import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LockScreen } from "@/components/play/LockScreen";
import { Reader } from "@/components/reader/Reader";
import type { ParagraphStyle } from "@/lib/books/types";
import { gateFor, RULES } from "@/lib/play/rules";
import { getPlayState } from "@/lib/play/server";
import { requireReader } from "@/lib/supabase/server";
import type { Annotation, LibraryItem } from "@/lib/types";

export const metadata: Metadata = { title: "Reading" };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function ReadPage({ params, searchParams }: PageProps<"/read/[bookId]">) {
  const { bookId } = await params;
  const { chapter: asked, p } = await searchParams;
  if (!UUID.test(bookId)) notFound();
  const { supabase, reader } = await requireReader();

  const [entry, contents, annotations, profile, quizzes, play] = await Promise.all([
    supabase.from("library_entries").select("*, books(*)").eq("book_id", bookId).eq("user_id", reader.id).maybeSingle<LibraryItem>(),
    supabase.from("chapters").select("position, title").eq("book_id", bookId).order("position"),
    supabase.from("annotations").select("*").eq("book_id", bookId).order("chapter_position").order("paragraph").order("created_at").limit(1000),
    supabase.from("profiles").select("language").eq("id", reader.id).maybeSingle(),
    supabase.from("quiz_progress").select("chapter_position, skipped_at, attempts").eq("book_id", bookId).limit(600),
    getPlayState(supabase),
  ]);
  const problem = entry.error ?? contents.error ?? annotations.error ?? quizzes.error;
  if (problem) throw new Error(`Could not open the book: ${problem.message}`);
  if (!entry.data?.books || !contents.data?.length) notFound();

  const wanted = typeof asked === "string" && /^\d{1,3}$/.test(asked) ? Number(asked) : entry.data.chapter_position;
  const position = Math.min(wanted, contents.data.length - 1);
  // While the lock is on, only the chapter the reader was in stays open.
  if (!gateFor(play, { bookId, chapter: position }).open) {
    const resume = play.lockedBook && play.lockedChapter !== null ? `/read/${play.lockedBook}?chapter=${play.lockedChapter}` : null;
    return <LockScreen secondsLeft={play.secondsLeft} resumeHref={resume} outfit={entry.data.theme_override ?? entry.data.books.genre} />;
  }
  // A link to one passage, such as a card's source. Looking at it keeps the reader's own place.
  const passage = typeof p === "string" && /^\d{1,5}$/.test(p) ? Number(p) : null;
  const chapter = await supabase.from("chapters").select("paragraphs, styles").eq("book_id", bookId).eq("position", position).single();
  if (chapter.error) throw new Error(`Could not open the chapter: ${chapter.error.message}`);

  const tried = quizzes.data ?? [];
  const here = tried.find((q) => q.chapter_position === position);
  const quiz = {
    skipsLeft: Math.max(0, RULES.skipsPerBook - tried.filter((q) => q.skipped_at).length),
    status: here?.attempts ? ("taken" as const) : here?.skipped_at ? ("skipped" as const) : ("new" as const),
  };

  return (
    <Reader
      key={`${bookId}-${position}-${passage}`}
      item={entry.data}
      position={position}
      chapters={contents.data.map((c) => c.title as string)}
      paragraphs={chapter.data.paragraphs as string[]}
      styles={(chapter.data.styles ?? {}) as Record<string, ParagraphStyle>}
      initialAnnotations={annotations.data as Annotation[]}
      readerId={reader.id}
      language={profile.data?.language === "ta" || (!profile.data && entry.data.books.language === "ta") ? "ta" : "en"}
      startAt={passage ?? (position === entry.data.chapter_position ? entry.data.paragraph : 0)}
      visiting={passage !== null}
      quiz={quiz}
      play={play}
    />
  );
}
