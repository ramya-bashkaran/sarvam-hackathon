import type { Metadata } from "next";
import { requireFullReader } from "@/lib/community/guard";
import { ErrorState } from "@/components/community/ErrorState";
import { MysteryView } from "@/components/community/MysteryView";
import type { MysteryChallenge, MysteryHistoryItem } from "@/lib/community/mystery/types";

export const metadata: Metadata = {
  title: "Daily Mystery | Readora Community",
  description: "One mystery a day, written from the chapters you have read.",
};

export default async function MysteryPage() {
  const { supabase } = await requireFullReader();
  const [today, history] = await Promise.all([supabase.rpc("mystery_today"), supabase.rpc("mystery_history", { p_limit: 10 })]);
  if (today.error || history.error) {
    return <ErrorState title="The mystery is not available" message="BookieBee couldn't load today's mystery. Please try again in a moment." />;
  }
  return <MysteryView initial={today.data as MysteryChallenge | null} history={(history.data ?? []) as MysteryHistoryItem[]} />;
}
