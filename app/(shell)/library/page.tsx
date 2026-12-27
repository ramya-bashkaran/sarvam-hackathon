import type { Metadata } from "next";
import { Library } from "@/components/library/Library";
import { isDriveNotice } from "@/lib/account";
import { getLibrary, getReadyBooks } from "@/lib/library";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  const { drive } = await searchParams;
  const { supabase, reader } = await requireReader();
  const items = await getLibrary(supabase);
  return <Library items={items} ready={await getReadyBooks(supabase, items)} readerId={reader.id} drive={isDriveNotice(drive) ? drive : undefined} />;
}
