import { z } from "zod";
import { must } from "@/lib/bee/prepare";
import { checkReadingJob } from "@/lib/sarvam/documents";
import { getReader } from "@/lib/supabase/server";
import { explainPages } from "@/lib/pages/answer";
import { problem } from "@/lib/talk/answer";

export const maxDuration = 60;

/** How a batch of pages is getting on, and its text once it's ready. Only for the reader who sent it. */
export async function GET(_: Request, { params }: RouteContext<"/api/pages/[jobId]">) {
  const { jobId } = await params;
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to read pages.");
  if (!z.uuid().safeParse(jobId).success) return problem(404, "We couldn't find those pages.");
  try {
    const job = must(await supabase.from("page_jobs").select("pages, sarvam_job").eq("id", jobId).eq("user_id", reader.id).maybeSingle()) as { pages: number; sarvam_job: string | null } | null;
    if (!job?.sarvam_job) return problem(404, "We couldn't find those pages.");
    return Response.json(await checkReadingJob(job.sarvam_job, job.pages));
  } catch (error) {
    return explainPages(error);
  }
}
