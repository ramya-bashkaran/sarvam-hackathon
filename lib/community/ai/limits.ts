import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type CommunityLimitName =
  | "community_ai_moderate"
  | "community_ai_helper"
  | "community_ai_mystery"
  | "community_ai_search";

/** Counts one use of Sarvam against the reader's daily limit. False when the limit is used up, or when we can't tell. */
export async function spendCommunityLimit(supabase: SupabaseClient, what: CommunityLimitName): Promise<boolean> {
  const { data, error } = await supabase.rpc("claim_community_ai", { what });
  if (error) {
    console.error("Community AI limit check failed:", error.message);
    return false;
  }
  return data === true;
}
