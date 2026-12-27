import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "@/lib/must";

/** Supabase lists and removes at most this many files at a time. */
const MOST = 1000;
type Files = ReturnType<SupabaseClient["storage"]["from"]>;

/**
 * Removes every recording made for a reader. Files live at <reader>/<episode or narration>/<part>.mp3, and don't go away with the account.
 * It lists what is really there, so files left behind by an older delete go too. Audio the team has shared with everyone stays.
 * WhatsApp voice replies sit straight under the reader, at <reader>/<message>.mp3.
 */
export async function removeAudio(admin: SupabaseClient, reader: string) {
  for (const kind of ["podcasts", "narrations"] as const) {
    const shared = must(await admin.from(kind).select("id").eq("folder", reader).is("user_id", null)) as { id: string }[];
    const keep = new Set(shared.map(({ id }) => id));
    // The rows go before the files, so nothing is left pointing at a recording that is gone.
    must(await admin.from(kind).delete().eq("user_id", reader));
    const files = admin.storage.from(kind);
    const paths: string[] = [];
    for (const folder of await namesIn(files, reader)) {
      if (!keep.has(folder)) paths.push(...(await namesIn(files, `${reader}/${folder}`)).map((name) => `${reader}/${folder}/${name}`));
    }
    for (let i = 0; i < paths.length; i += MOST) must(await files.remove(paths.slice(i, i + MOST)));
  }
  const voice = admin.storage.from("whatsapp-voice");
  const replies = (await namesIn(voice, reader)).map((name) => `${reader}/${name}`);
  for (let i = 0; i < replies.length; i += MOST) must(await voice.remove(replies.slice(i, i + MOST)));
}

async function namesIn(files: Files, path: string) {
  const names: string[] = [];
  for (;;) {
    const page = must(await files.list(path, { limit: MOST, offset: names.length })) as { name: string }[];
    names.push(...page.map(({ name }) => name));
    if (page.length < MOST) return names;
  }
}
