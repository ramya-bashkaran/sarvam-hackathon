import { guardApi } from "@/lib/community/guard";

/** The reader's quest board. Quests are made on first look, and progress is only ever read here. */
export async function GET() {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;

  const { data, error } = await guarded.supabase.rpc("quest_board");
  if (error || !data) {
    console.error("Quest board error:", error?.message);
    return Response.json({ error: "quests_failed" }, { status: 502 });
  }
  return Response.json(data);
}
