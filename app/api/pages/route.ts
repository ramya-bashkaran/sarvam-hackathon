import { must } from "@/lib/bee/prepare";
import { MAX_BATCH_BYTES, PAGES_PER_JOB } from "@/lib/pages/limits";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { startReading } from "@/lib/sarvam/documents";
import { getReader } from "@/lib/supabase/server";
import { explainPages } from "@/lib/pages/answer";
import { problem } from "@/lib/talk/answer";
import { isLanguage } from "@/lib/languages";

export const maxDuration = 120;

/** Only pictures get through. A PDF could hold many pages and count as one. */
async function isPicture(file: Blob) {
  const [a, b, c] = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  return a === 0xff && b === 0xd8 && c === 0xff;
}

/** Sends pictures of pages to Sarvam to read. They aren't kept here. */
export async function POST(request: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to read pages.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BATCH_BYTES + 100_000) return problem(413, "Those pictures are too large. Try fewer pages.");
  const form = await request.formData().catch(() => null);
  const pictures = form?.getAll("page").filter((p): p is File => typeof p !== "string") ?? [];
  const language = form?.get("language");
  if (!pictures.length || pictures.length > PAGES_PER_JOB || !isLanguage(language)) {
    return problem(400, "Something went wrong. Reload the page and try again.");
  }
  if (pictures.reduce((sum, p) => sum + p.size, 0) > MAX_BATCH_BYTES) return problem(413, "Those pictures are too large. Try fewer pages.");
  if (!(await Promise.all(pictures.map(isPicture))).every(Boolean)) return problem(415, "Only pictures of pages can be read.");

  try {
    if (!sarvamIsReady()) throw new SarvamError("setup");
    const id = must(await supabase.rpc("claim_pages", { count: pictures.length })) as string | null;
    if (!id) return problem(429, "Sarvam has read all the pages it can today. Come back tomorrow for more.");
    const job = await startReading(id, pictures, language);
    must(await supabase.from("page_jobs").update({ sarvam_job: job }).eq("id", id));
    return Response.json({ job: id }, { status: 201 });
  } catch (error) {
    return explainPages(error);
  }
}
