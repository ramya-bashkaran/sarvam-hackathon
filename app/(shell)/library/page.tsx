import type { Metadata } from "next";
import { Library } from "@/components/library/Library";
import { getLibrary, getReadyBooks } from "@/lib/library";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage() {
  const { supabase, reader } = await requireReader();
  const items = await getLibrary(supabase);
  return <Library items={items} ready={await getReadyBooks(supabase, items)} readerId={reader.id} />;
}
