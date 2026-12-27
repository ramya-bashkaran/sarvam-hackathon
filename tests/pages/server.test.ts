// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ID = "3f0c8a52-7c1e-4a57-9f0e-1f2d3c4b5a69";
const h = vi.hoisted(() => ({
  reader: { id: "reader" } as { id: string } | null,
  claim: null as string | null,
  job: null as unknown,
  asked: [] as [string, unknown][],
}));
vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: {
      rpc: async (name: string, args: unknown) => (h.asked.push([name, args]), { data: h.claim, error: null }),
      from: () => {
        const query: Record<string, unknown> = { then: (done: (v: unknown) => void) => done({ data: null, error: null }) };
        query.update = (row: unknown) => (h.asked.push(["update", row]), query);
        query.select = () => query;
        query.eq = (column: string, value: unknown) => (h.asked.push([column, value]), query);
        query.maybeSingle = async () => ({ data: h.job, error: null });
        return query;
      },
    },
  }),
}));
const { POST } = await import("@/app/api/pages/route");
const { GET } = await import("@/app/api/pages/[jobId]/route");

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const send = (files: Uint8Array[], language = "en") => {
  const form = new FormData();
  files.forEach((bytes) => form.append("page", new Blob([bytes as Uint8Array<ArrayBuffer>]), "page.jpg"));
  form.append("language", language);
  return POST(new Request("http://local/api/pages", { method: "POST", body: form }));
};
const check = (jobId = ID) => GET(new Request("http://local/"), { params: Promise.resolve({ jobId }) });
const answers = (...replies: [number, unknown][]) => {
  const mock = vi.fn<typeof fetch>();
  replies.forEach(([status, body]) => mock.mockResolvedValueOnce(Response.json(body, { status })));
  vi.stubGlobal("fetch", mock);
  return mock;
};

beforeEach(() => {
  Object.assign(h, { reader: { id: "reader" }, claim: ID, job: { pages: 2, sarvam_job: "job/1" }, asked: [] });
  vi.stubEnv("SARVAM_API_KEY", "secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sending pages", () => {
  it("sends one Tamil job for the pictures, and never shows Sarvam's job name", async () => {
    const mock = answers([201, { job_id: "sarvam-1", status: "pending" }]);
    const response = await send([JPEG, JPEG], "ta");
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ job: ID });
    const [url, init] = mock.mock.calls[0];
    expect(String(url)).toMatch(/\/doc-ai\/v1\/job\/parse$/);
    expect(init?.headers).toMatchObject({ "api-subscription-key": "secret", "Idempotency-Key": ID });
    const form = init?.body as FormData;
    expect(form.get("language")).toBe("ta-IN");
    expect((form.getAll("file") as File[]).map((f) => f.name)).toEqual(["page-1.jpg", "page-2.jpg"]);
    expect(h.asked).toContainEqual(["claim_pages", { count: 2 }]);
    expect(h.asked).toContainEqual(["update", { sarvam_job: "sarvam-1" }]);
  });
  it("turns away everything but small batches of pictures, before anything is counted", async () => {
    const mock = answers();
    const pdf = new TextEncoder().encode("%PDF-1.7 many pages");
    expect((await send([JPEG, pdf])).status).toBe(415);
    expect((await send([])).status).toBe(400);
    expect((await send(Array(11).fill(JPEG))).status).toBe(400);
    expect((await send([JPEG], "fr")).status).toBe(400);
    const large = new Uint8Array(4_050_000);
    large.set(JPEG);
    expect((await send([large])).status).toBe(413);
    h.reader = null;
    expect((await send([JPEG])).status).toBe(401);
    expect(h.asked).toEqual([]);
    expect(mock).not.toHaveBeenCalled();
  });
  it("stops at the daily limit without calling Sarvam", async () => {
    const mock = answers();
    h.claim = null;
    expect((await send([JPEG])).status).toBe(429);
    expect(mock).not.toHaveBeenCalled();
  });
  it("explains missing credits", async () => {
    answers([402, {}]);
    const response = await send([JPEG]);
    expect(response.status).toBe(503);
    expect((await response.json()).message).toContain("credits");
  });
});

describe("checking pages", () => {
  it("only looks up the reader's own job", async () => {
    answers([200, { status: "running", usage: { pages_processed: 1 } }]);
    expect(await (await check()).json()).toEqual({ state: "working", done: 1 });
    expect(h.asked).toContainEqual(["user_id", "reader"]);
    h.job = null;
    expect((await check()).status).toBe(404);
    expect((await check("nope")).status).toBe(404);
  });
  it("returns text in reading order, matched to the right picture", async () => {
    const block = (reading_order: number, text: string, layout_tag = "Section Title") => ({ reading_order, text, layout_tag });
    const mock = answers([200, { status: "completed", usage: {} }], [200, {
      documents: [
        { filename: "page-2.jpg", pages: [{ page_num: 1, blocks: [block(2, "d"), block(1, "c")] }] },
        { filename: "page-1.jpg", pages: [{ page_num: 1, blocks: [block(1, "a"), block(2, "b", "paragraph")] }] },
      ],
    }]);
    const body = await (await check()).json();
    expect(body.pages[0]).toEqual([{ text: "a", tag: "section-title" }, { text: "b", tag: "paragraph" }]);
    expect(body.pages[1].map((b: { text: string }) => b.text)).toEqual(["c", "d"]);
    expect(String(mock.mock.calls[0][0])).toContain("/job/job%2F1/status");
  });
  it("marks pages that failed", async () => {
    answers([200, { status: "failed" }]);
    expect(await (await check()).json()).toEqual({ state: "done", pages: [null, null] });
    answers([200, { status: "partially_completed" }], [200, { documents: [{ filename: "page-1.jpg", pages: [{ blocks: [{ text: "a" }] }] }, { filename: "page-2.jpg", pages: null }] }]);
    expect((await (await check()).json()).pages).toEqual([[{ text: "a", tag: "" }], null]);
  });
});
