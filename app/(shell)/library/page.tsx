import type { Metadata } from "next";
import { Library } from "@/components/library/Library";
import { getLibrary } from "@/lib/library";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage() {
  const { supabase, reader } = await requireReader();
  return <Library items={await getLibrary(supabase)} readerId={reader.id} />;
}
