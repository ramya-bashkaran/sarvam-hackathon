import type { Metadata } from "next";
import { requireFullReader } from "@/lib/community/guard";
import { CompeteHub } from "@/components/community/CompeteHub";
import { ErrorState } from "@/components/community/ErrorState";
import type { CompetitionCard, Invite } from "@/lib/community/scoring";

export const metadata: Metadata = {
  title: "Compete | Readora Community",
  description: "Reading competitions for readers and clubs.",
};

export default async function CompetePage() {
  const { supabase } = await requireFullReader();
  const [browse, mine, history, inbox] = await Promise.all([
    supabase.rpc("competition_list", { p_scope: "browse" }),
    supabase.rpc("competition_list", { p_scope: "mine" }),
    supabase.rpc("competition_list", { p_scope: "history" }),
    supabase.rpc("competition_inbox"),
  ]);
  if (browse.error || mine.error || history.error || inbox.error) {
    return <ErrorState title="Competitions are not available" message="BookieBee couldn't load competitions. Please try again in a moment." />;
  }
  return (
    <CompeteHub
      lists={{ browse: browse.data as CompetitionCard[], mine: mine.data as CompetitionCard[], history: history.data as CompetitionCard[] }}
      invites={inbox.data as Invite[]}
    />
  );
}
