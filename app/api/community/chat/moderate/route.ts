import { z } from "zod";
import { guardApi } from "@/lib/community/guard";
import { moderateMessage } from "@/lib/community/ai/moderate";
import { spendCommunityLimit } from "@/lib/community/ai/limits";
import { createAdminClient } from "@/lib/supabase/admin";

const body = z.object({ messageId: z.number().int().positive() });

/** Looks at a message its writer just sent. A toxic one is hidden from everyone but the writer and the club's admins. A spoiler gets a cover. */
export async function POST(req: Request) {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const { supabase, reader } = guarded;
  const { data: message } = await supabase.from("chat_messages").select("id, body, user_id").eq("id", parsed.data.messageId).maybeSingle();
  if (!message || message.user_id !== reader.id) return Response.json({ error: "not_found" }, { status: 404 });
  if (!(await spendCommunityLimit(supabase, "community_ai_moderate"))) return Response.json({ flagged: false, skipped: true });

  const result = await moderateMessage(message.body);
  if (result.isToxic || result.isSpoiler) {
    const { error } = await createAdminClient().from("chat_messages").update({ is_toxic: result.isToxic, is_spoiler: result.isSpoiler }).eq("id", message.id);
    if (error) console.error("Could not save the moderation result:", error.message);
  }
  return Response.json({ flagged: result.isToxic || result.isSpoiler, toxic: result.isToxic, spoiler: result.isSpoiler });
}
