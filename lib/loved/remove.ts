import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "@/lib/must";
import { deleteVoice } from "@/lib/sarvam/voices";
import { removeRecordings } from "@/lib/supabase/audio";

/** Deletes one of a reader's copied voices, or all of them: at Sarvam first, then every recording made with it, then our own row. Safe to try again after a failure. */
export async function removeLovedVoice(admin: SupabaseClient, reader: string, only?: string): Promise<boolean> {
  const mine = admin.from("reader_voices").select("id, sarvam_id").eq("user_id", reader);
  const voices = must(await (only ? mine.eq("id", only) : mine)) as { id: string; sarvam_id: string }[];
  for (const voice of voices) {
    await deleteVoice(voice.sarvam_id);
    const made = must(await admin.from("narrations").select("id").eq("voice_id", voice.id)) as { id: string }[];
    await removeRecordings(admin, "narrations", reader, made.map(({ id }) => id));
    // The narrations' rows go with this one.
    must(await admin.from("reader_voices").delete().eq("id", voice.id));
  }
  return voices.length > 0;
}
