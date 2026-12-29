import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AddPages } from "@/components/library/AddPages";
import { requireReader } from "@/lib/supabase/server";
import type { Book } from "@/lib/types";
import { asLanguage } from "@/lib/languages";

export const metadata: Metadata = { title: "Add pages" };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Photographs of a printed book, for a new book or the end of one the reader added. */
export default async function PagesPage({ searchParams }: PageProps<"/library/pages">) {
  const { book: asked } = await searchParams;
  const { supabase, reader } = await requireReader();
  const profile = await supabase.from("profiles").select("language").eq("id", reader.id).maybeSingle();
  let book = null;
  if (asked !== undefined) {
    if (typeof asked !== "string" || !UUID.test(asked)) notFound();
    const found = await supabase.from("books").select("id, title, language, chapter_count").eq("id", asked).eq("owner_id", reader.id).maybeSingle<Pick<Book, "id" | "title" | "language" | "chapter_count">>();
    if (found.error) throw new Error(`Could not open the book: ${found.error.message}`);
    if (!found.data) notFound();
    book = found.data;
  }
  const language = book && book.language !== "other" ? book.language : asLanguage(profile.data?.language);
  return <AddPages book={book} language={language} />;
}
