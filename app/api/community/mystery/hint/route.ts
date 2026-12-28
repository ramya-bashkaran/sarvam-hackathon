import { z } from "zod";
import { guardApi } from "@/lib/community/guard";
import { problem } from "@/lib/talk/answer";

const body = z.object({ id: z.uuid() });

/** The next hint. Each one lowers the reward. */
export async function POST(request: Request) {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");

  const { data, error } = await guarded.supabase.rpc("mystery_hint", { p_id: parsed.data.id });
  if (error) {
    if (error.code === "P0002") return problem(404, "That challenge isn't available any more.");
    console.error("Mystery hint error:", error.message);
    return problem(502, "We couldn't get a hint. Try again.");
  }
  return Response.json(data);
}
