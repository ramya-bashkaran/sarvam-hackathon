import type { Metadata } from "next";
import { Library } from "@/components/library/Library";
import { getLibrary } from "@/lib/library";
import { getPlayState } from "@/lib/play/server";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage() {
  const { supabase, reader } = await requireReader();
  const [items, play] = await Promise.all([getLibrary(supabase), getPlayState(supabase)]);
  return <Library items={items} readerId={reader.id} lockedOut={play.locked} openBook={play.lockedBook} />;
}
