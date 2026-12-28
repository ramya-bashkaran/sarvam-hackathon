import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFullReader } from "@/lib/community/guard";
import { CompetitionPage } from "@/components/community/CompetitionPage";
import { ErrorState } from "@/components/community/ErrorState";
import type { CompetitionView } from "@/lib/community/scoring";

export const metadata: Metadata = { title: "Competition | Readora Community" };

export default async function CompetitionRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { supabase, reader } = await requireFullReader();
  const view = await supabase.rpc("competition_view", { p_id: id });
  if (view.error) {
    if (view.error.message === "competition_not_found") notFound();
    return <ErrorState title="This competition isn't available" message="BookieBee couldn't load it. Please try again in a moment." />;
  }
  const clubs = await supabase.from("group_members").select("groups(id, name)").eq("user_id", reader.id).is("removed_at", null);
  const myClubs = ((clubs.data ?? []) as unknown as { groups: { id: string; name: string } | null }[]).flatMap((m) => (m.groups ? [m.groups] : []));
  return <CompetitionPage initial={view.data as unknown as CompetitionView} myClubs={myClubs} />;
}
