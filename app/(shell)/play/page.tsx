import type { Metadata } from "next";
import { GamesHub } from "@/components/games/shell/GamesHub";
import { getLibrary } from "@/lib/library";
import { getPlayState } from "@/lib/play/server";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Games" };

export default async function PlayPage() {
  const { supabase } = await requireReader();
  const [library, play] = await Promise.all([getLibrary(supabase), getPlayState(supabase)]);
  // The book the reader is in: the one on the Reading shelf, or else the one opened last.
  const current = library.find((item) => item.shelf === "reading") ?? library[0];
  const book = current ? { id: current.book_id, title: current.books.title, chapter: Math.min(current.chapter_position, current.furthest_chapter) } : null;
  return <GamesHub book={book} play={play} />;
}
