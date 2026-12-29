import { fromSarvam, type ReadBlock } from "@/lib/books/blocks";
import type { PageBlock } from "@/lib/books/layout";
import { MAX_BATCH_BYTES, PAGES_PER_JOB } from "./limits";
import type { Language } from "@/lib/languages";

export interface PagesRead {
  /** One entry for each picture, in order. Null where nothing could be read. */
  pages: (PageBlock[] | null)[];
  /** Why some pages are missing, in words for the reader. */
  problem: string;
}

interface Options {
  total: number;
  language: Language;
  signal: AbortSignal;
  onProgress: (done: number) => void;
}

const POLL_MS = 3000;
const GIVE_UP_MS = 6 * 60_000;
const OFFLINE = "We couldn't reach Readora. Check your connection and try again.";

class PagesProblem extends Error {}

async function ask<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new TypeError(OFFLINE);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new PagesProblem(body?.message ?? "Those pages couldn't be read. Try again.");
  return body as T;
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, stop) => {
  const timer = setTimeout(done, ms);
  signal.addEventListener("abort", () => (clearTimeout(timer), stop(signal.reason)), { once: true });
});

type Check = { state: "working"; done: number } | { state: "done"; pages: (ReadBlock[] | null)[] };

async function follow(job: string, signal: AbortSignal, onDone: (done: number) => void): Promise<(ReadBlock[] | null)[]> {
  const until = Date.now() + GIVE_UP_MS;
  let misses = 0;
  while (Date.now() < until) {
    await wait(POLL_MS, signal);
    try {
      const check = await ask<Check>(`/api/pages/${job}`, { signal });
      misses = 0;
      if (check.state === "done") return check.pages;
      onDone(check.done);
    } catch (error) {
      // The pages are already paid for, so a short hiccup shouldn't lose them.
      if (signal.aborted || ++misses >= 4) throw error;
    }
  }
  throw new PagesProblem("Sarvam is taking too long with these pages. Try again later.");
}

/** Sends pictures in batches and waits for their text. Pages that did work are kept when others fail. */
export async function readPages(pictures: AsyncIterable<Blob>, { total, language, signal, onProgress }: Options): Promise<PagesRead> {
  const pages: PagesRead["pages"] = Array(total).fill(null);
  const done: number[] = [];
  const waiting: Promise<void>[] = [];
  let problem = "";
  const failed = (error: unknown) => {
    if (signal.aborted) return;
    if (!(error instanceof PagesProblem) && !(error instanceof TypeError && error.message === OFFLINE)) console.error("Could not read pages", error);
    problem ||= error instanceof PagesProblem || (error as Error).message === OFFLINE ? (error as Error).message : "We couldn't prepare those pages. Try again.";
  };

  let batch: Blob[] = [];
  let sent = 0;
  const send = async () => {
    if (!batch.length) return;
    const form = new FormData();
    batch.forEach((picture) => form.append("page", picture, "page.jpg"));
    form.append("language", language);
    const [first, index] = [sent, done.length];
    done.push(0);
    sent += batch.length;
    const count = batch.length;
    batch = [];
    const { job } = await ask<{ job: string }>("/api/pages", { method: "POST", body: form, signal });
    const report = (n: number) => {
      done[index] = n;
      onProgress(done.reduce((a, b) => a + b, 0));
    };
    waiting.push(follow(job, signal, report).then((found) => {
      found.forEach((blocks, i) => {
        const read = blocks && fromSarvam(blocks);
        if (read?.length) pages[first + i] = read;
      });
      report(count);
    }).catch(failed));
  };

  try {
    let bytes = 0;
    for await (const picture of pictures) {
      signal.throwIfAborted();
      if (batch.length === PAGES_PER_JOB || (batch.length && bytes + picture.size > MAX_BATCH_BYTES)) {
        await send();
        bytes = 0;
      }
      batch.push(picture);
      bytes += picture.size;
    }
    await send();
  } catch (error) {
    failed(error);
  }
  await Promise.all(waiting);
  signal.throwIfAborted();
  return { pages, problem };
}
