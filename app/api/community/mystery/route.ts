import { guardApi } from "@/lib/community/guard";
import { openMystery } from "@/lib/community/mystery/generate";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 130;

/** Today's challenge, or null when the reader has not opened one yet. */
export async function GET() {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  const { data, error } = await guarded.supabase.rpc("mystery_today");
  if (error) {
    console.error("Mystery today error:", error.message);
    return problem(502, "We couldn't load today's mystery. Try again.");
  }
  return Response.json(data);
}

/** Opens today's challenge. It is written once from a chapter the reader has reached, and kept. */
export async function POST() {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  try {
    return Response.json(await openMystery(guarded.supabase, guarded.reader.id));
  } catch (error) {
    return explain(error);
  }
}
