import { must } from "@/lib/must";
import { getReader } from "@/lib/supabase/server";
import { problem } from "@/lib/talk/answer";

/** Gives the signed-in reader a one-time code to send to the bot. A new code replaces any older one. */
export async function POST() {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to link WhatsApp.");
  if (reader.isGuest) return problem(403, "Add an email and password to link WhatsApp.");
  try {
    const code = must(await supabase.rpc("make_whatsapp_code"));
    if (typeof code !== "string") throw new Error("No code came back.");
    return Response.json({ code });
  } catch (error) {
    console.error("Making a WhatsApp code failed", error);
    return problem(500, "We couldn't make a code. Try again.");
  }
}

/** Removes the reader's own link. */
export async function DELETE() {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in first.");
  const { error } = await supabase.from("whatsapp_links").delete().eq("user_id", reader.id);
  if (error) {
    console.error("Unlinking WhatsApp failed", error);
    return problem(500, "We couldn't unlink WhatsApp. Try again.");
  }
  return Response.json({ unlinked: true });
}
