import type { ReactNode } from "react";
import { getReader } from "@/lib/supabase/server";
import { CommunityTabs } from "@/components/community/CommunityTabs";
import { CommunityHeader } from "@/components/community/CommunityHeader";
import { GuestGate } from "@/components/community/GuestGate";
import type { CommunityProfile } from "@/lib/types";
import circle from "./circle.module.css";

export default async function CommunityLayout({ children }: { children: ReactNode }) {
  const { supabase, reader } = await getReader();

  if (!reader || reader.isGuest) {
    return <GuestGate />;
  }

  const { data } = await supabase.rpc("community_profile_get");
  const profile = (data ?? {
    user_id: reader.id,
    xp: 0,
    points: 0,
    level: 1,
    week_xp: 0,
    week_points: 0,
    equipped_costume: null,
    display_name: "Reader",
    costumes: [],
    badges: [],
  }) as CommunityProfile;

  return (
    <div className={circle.circle}>
      <CommunityHeader profile={profile} />
      <CommunityTabs />
      {children}
    </div>
  );
}
