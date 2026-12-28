import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "@/lib/must";
import { deleteVoice } from "@/lib/sarvam/voices";
import { removeRecordings } from "@/lib/supabase/audio";

/** Deletes a reader's copied voice: at Sarvam first, then every recording made with it, then our own row. Safe to try again after a failure. */
export async function removeLovedVoice(admin: SupabaseClient, reader: string): Promise<boolean> {
  const voice = must(await admin.from("reader_voices").select("id, sarvam_id").eq("user_id", reader).maybeSingle()) as { id: string; sarvam_id: string } | null;
  if (!voice) return false;
  await deleteVoice(voice.sarvam_id);
  const made = must(await admin.from("narrations").select("id").eq("voice_id", voice.id)) as { id: string }[];
  await removeRecordings(admin, "narrations", reader, made.map(({ id }) => id));
  // The narrations' rows go with this one.
  must(await admin.from("reader_voices").delete().eq("id", voice.id));
  return true;
}
