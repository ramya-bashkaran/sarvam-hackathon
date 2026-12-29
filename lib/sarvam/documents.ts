import "server-only";
import { z } from "zod";
import type { ReadBlock } from "@/lib/books/blocks";
import { call, SarvamError } from "./client";
import type { Language } from "@/lib/languages";

/** Sarvam Document AI. It reads pictures of pages. https://docs.sarvam.ai/doc-ai/parse/overview */

const PATH = "/doc-ai/v1/job";
/** Sarvam's words for a job that has stopped, whether or not it worked. */
const DONE = new Set(["completed", "partially_completed", "failed", "rejected"]);

const started = z.object({ job_id: z.string().min(1).max(200) });
const status = z.object({ status: z.string(), usage: z.object({ pages_processed: z.number().catch(0) }).partial().optional() });
const results = z.object({
  documents: z.array(z.object({
    filename: z.string().optional(),
    pages: z.array(z.object({
      page_num: z.number().catch(1),
      blocks: z.array(z.object({ text: z.string().nullish(), layout_tag: z.string().nullish(), reading_order: z.number().nullish() })).nullish(),
    })).nullish(),
  })).nullish(),
});

/** Sends pictures of pages. `id` makes a retry safe: Sarvam won't start or charge for the same job twice. */
export async function startReading(id: string, pictures: Blob[], language: Language): Promise<string> {
  const form = new FormData();
  pictures.forEach((picture, i) => form.append("file", new File([picture], `page-${i + 1}.jpg`, { type: "image/jpeg" })));
  form.append("language", `${language}-IN`);
  form.append("output_format", "json");
  const response = await call(`${PATH}/parse`, { form, headers: { "Idempotency-Key": id }, timeoutMs: 45_000 });
  const parsed = started.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new SarvamError("invalid");
  return parsed.data.job_id;
}

export type Reading =
  | { state: "working"; done: number }
  /** One entry for each picture, in order. Null where Sarvam couldn't read it. */
  | { state: "done"; pages: (ReadBlock[] | null)[] };

export async function checkReadingJob(job: string, count: number): Promise<Reading> {
  const path = `${PATH}/${encodeURIComponent(job)}`;
  const now = status.safeParse(await (await call(`${path}/status`, { timeoutMs: 15_000 })).json().catch(() => null));
  if (!now.success) throw new SarvamError("invalid");
  if (!DONE.has(now.data.status)) return { state: "working", done: Math.min(count, now.data.usage?.pages_processed ?? 0) };
  if (now.data.status === "failed" || now.data.status === "rejected") {
    console.error(`Sarvam could not read job ${job}: ${now.data.status}`);
    return { state: "done", pages: Array(count).fill(null) };
  }

  const found = results.safeParse(await (await call(`${path}/results`, { timeoutMs: 30_000 })).json().catch(() => null));
  if (!found.success) throw new SarvamError("invalid");
  const pages: (ReadBlock[] | null)[] = Array(count).fill(null);
  (found.data.documents ?? []).forEach((document, i) => {
    const named = Number(/page-(\d+)\.jpg$/.exec(document.filename ?? "")?.[1]);
    const place = named >= 1 && named <= count ? named - 1 : i;
    if (place >= count) return;
    const blocks = (document.pages ?? []).sort((a, b) => a.page_num - b.page_num).flatMap((page) =>
      (page.blocks ?? []).map((b, n) => ({ ...b, order: b.reading_order ?? n })).sort((a, b) => a.order - b.order)
        .map((b) => ({ text: (b.text ?? "").slice(0, 20_000), tag: (b.layout_tag ?? "").toLowerCase().replace(/[\s_]+/g, "-").slice(0, 40) })));
    if (blocks.length) pages[place] = blocks;
  });
  return { state: "done", pages };
}
