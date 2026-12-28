import { cookies } from "next/headers";
import { DRIVE_COOKIE, DRIVE_COOKIE_PATH, NEXT_COOKIE } from "@/lib/account";
import { removeLovedVoice } from "@/lib/loved/remove";
import { createAdminClient } from "@/lib/supabase/admin";
import { removeAudio } from "@/lib/supabase/audio";
import { getReader } from "@/lib/supabase/server";
import { problem } from "@/lib/talk/answer";

export const maxDuration = 60;

/** Deletes the signed-in reader. Every table that points at auth.users deletes its rows too. Audio is kept as files, so it goes first. */
export async function DELETE() {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in first.");
  try {
    const admin = createAdminClient();
    // First, while we still know its id at Sarvam. If this fails, the account stays, so the voice can still be deleted.
    await removeLovedVoice(admin, reader.id);
    await removeAudio(admin, reader.id);
    // A book on a club shelf can't be deleted, so the shelf rows go first.
    const shelf = await admin.from("group_books").delete().eq("added_by", reader.id);
    if (shelf.error) throw shelf.error;
    const { error } = await admin.auth.admin.deleteUser(reader.id);
    if (error) throw error;
  } catch (error) {
    console.error("Deleting the account failed", error);
    return problem(500, "We couldn't delete your account. Try again.");
  }
  // The account is gone, so the server may refuse this. The cookies are cleared below either way.
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (name.startsWith("sb-") || name === NEXT_COOKIE) store.delete(name);
  }
  // This request doesn't carry the Drive pass, which only the Library page gets.
  store.delete({ name: DRIVE_COOKIE, path: DRIVE_COOKIE_PATH });
  return Response.json({ deleted: true });
}
