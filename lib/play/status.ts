import "server-only";
import { cache } from "react";
import { NEW_DAY, type PlayStatus } from "@/lib/play/types";
import { requireReader } from "@/lib/supabase/server";

/** Reads the signed-in reader's play status once per server request. */
export const getPlayStatus = cache(async (): Promise<PlayStatus> => {
  const { supabase } = await requireReader();
  const { data } = await supabase.rpc("play_status");
  return (data as PlayStatus | null) ?? NEW_DAY;
});
