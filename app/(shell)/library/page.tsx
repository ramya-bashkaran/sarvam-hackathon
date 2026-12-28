import type { Metadata } from "next";
import { Library } from "@/components/library/Library";
import { isDriveNotice } from "@/lib/account";
import { getLibrary, getReadyBooks, notIn } from "@/lib/library";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  const { drive } = await searchParams;
  const { supabase, reader } = await requireReader();
  const [items, ready] = await Promise.all([getLibrary(supabase), getReadyBooks(supabase)]);
  return <Library items={items} ready={notIn(items, ready)} readerId={reader.id} drive={isDriveNotice(drive) ? drive : undefined} />;
}
