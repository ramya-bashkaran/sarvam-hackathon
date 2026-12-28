import { guardApi } from "@/lib/community/guard";
import { problem } from "@/lib/talk/answer";

/** Past challenges, newest first. `before` is the createdAt of the last one the page already has. */
export async function GET(request: Request) {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  const before = new URL(request.url).searchParams.get("before");
  if (before !== null && Number.isNaN(Date.parse(before))) return problem(400, "Something went wrong. Reload the page and try again.");

  const { data, error } = await guarded.supabase.rpc("mystery_history", { p_before: before, p_limit: 10 });
  if (error) {
    console.error("Mystery history error:", error.message);
    return problem(502, "We couldn't load your past mysteries. Try again.");
  }
  return Response.json(data);
}
