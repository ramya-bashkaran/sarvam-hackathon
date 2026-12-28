import type { Metadata } from "next";
import { requireFullReader } from "@/lib/community/guard";
import { ErrorState } from "@/components/community/ErrorState";
import { QuestBoardView } from "@/components/community/QuestBoardView";
import type { QuestBoard } from "@/lib/community/quests";

export const metadata: Metadata = {
  title: "Reading Quests | Readora Community",
  description: "Daily and weekly reading quests for you and your club.",
};

export default async function QuestsPage() {
  const { supabase } = await requireFullReader();
  const { data, error } = await supabase.rpc("quest_board");
  if (error || !data) {
    return <ErrorState title="Quests are not available" message="BookieBee couldn't load your quests. Please try again in a moment." />;
  }
  return <QuestBoardView initial={data as unknown as QuestBoard} />;
}
