import { cookies } from "next/headers";
import { NEXT_COOKIE } from "@/lib/account";
import { createAdminClient } from "@/lib/supabase/admin";
import { getReader } from "@/lib/supabase/server";
import { problem } from "@/lib/talk/answer";

/** Deletes the signed-in reader. Every table that points at auth.users deletes its rows too. */
export async function DELETE() {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in first.");
  try {
    const { error } = await createAdminClient().auth.admin.deleteUser(reader.id);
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
  return Response.json({ deleted: true });
}
