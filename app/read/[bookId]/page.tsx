import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Reader } from "@/components/reader/Reader";
import { BEFORE } from "@/lib/books/extras";
import type { ParagraphStyle } from "@/lib/books/types";
import { requireReader } from "@/lib/supabase/server";
import type { Annotation, LibraryItem } from "@/lib/types";
import { asLanguage } from "@/lib/languages";

export const metadata: Metadata = { title: "Reading" };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function ReadPage({ params, searchParams }: PageProps<"/read/[bookId]">) {
  const { bookId } = await params;
  const { chapter: asked, p, try: tour } = await searchParams;
  if (!UUID.test(bookId)) notFound();
  const { supabase, reader } = await requireReader();

  const [entry, contents, annotations, profile, memberships] = await Promise.all([
    supabase.from("library_entries").select("*, books(*)").eq("book_id", bookId).eq("user_id", reader.id).maybeSingle<LibraryItem>(),
    supabase.from("chapters").select("position, title").eq("book_id", bookId).order("position"),
    supabase.from("annotations").select("*").eq("book_id", bookId).order("chapter_position").order("paragraph").order("created_at").limit(1000),
    supabase.from("profiles").select("language").eq("id", reader.id).maybeSingle(),
    supabase.from("group_members").select("groups(id, name, chapter_count)").eq("book_id", bookId).eq("user_id", reader.id).limit(5),
  ]);
  const problem = entry.error ?? contents.error ?? annotations.error;
  if (problem) throw new Error(`Could not open the book: ${problem.message}`);
  if (!entry.data?.books || !contents.data?.length) notFound();

  // A new book opens at its first real chapter, past the title and copyright pages.
  const start = !entry.data.last_opened_at && contents.data[0].title === BEFORE ? 1 : entry.data.chapter_position;
  const wanted = typeof asked === "string" && /^\d{1,3}$/.test(asked) ? Number(asked) : start;
  const position = Math.min(wanted, contents.data.length - 1);
  // A link to one passage, such as a card's source. Looking at it keeps the reader's own place.
  const passage = typeof p === "string" && /^\d{1,5}$/.test(p) ? Number(p) : null;
  const chapter = await supabase.from("chapters").select("paragraphs, styles").eq("book_id", bookId).eq("position", position).single();
  if (chapter.error) throw new Error(`Could not open the chapter: ${chapter.error.message}`);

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
      language={asLanguage(profile.data?.language ?? entry.data.books.language)}
      startAt={passage ?? (position === entry.data.chapter_position ? entry.data.paragraph : 0)}
      visiting={passage !== null}
      tour={tour === "1" && passage === null}
      groups={((memberships.data ?? []) as unknown as { groups: { id: string; name: string; chapter_count: number } | null }[]).flatMap((m) => m.groups ? [{ id: m.groups.id, name: m.groups.name, same: m.groups.chapter_count === contents.data.length }] : [])}
    />
  );
}
