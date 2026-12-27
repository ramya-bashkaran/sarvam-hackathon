// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRIVE_LIMIT, allowDriveRequest, downloadDriveFile, extractDriveFileId, filenameFromDisposition, resetDriveLimits, sanitizeFilename } from "@/lib/drive";

const h = vi.hoisted(() => ({ reader: null as null | { id: string } }));
vi.mock("@/lib/supabase/server", () => ({ getReader: async () => ({ reader: h.reader, supabase: {} }) }));

const { GET } = await import("@/app/api/drive/route");
const ID = "1AbCdEfGhIjKlMnOpQrStUv";
const call = (url: string, headers?: Record<string, string>) => GET(new Request(`http://localhost/api/drive?url=${encodeURIComponent(url)}`, { headers }));

describe("extractDriveFileId", () => {
  it.each([
    [`https://drive.google.com/file/d/${ID}/view?usp=sharing`, ID],
    [`https://drive.google.com/open?id=${ID}`, ID],
    [`https://drive.google.com/uc?export=download&id=${ID}`, ID],
    [`https://docs.google.com/document/d/${ID}/edit`, ID],
    [`  ${ID}  `, ID],
  ])("reads %s", (input, id) => expect(extractDriveFileId(input)).toBe(id));

  it.each(["", "short", "https://example.com/file/d/" + ID, `http://drive.google.com/file/d/${ID}/view`, "https://drive.google.com/drive/my-drive", "not a url!"])(
    "rejects %j",
    (input) => expect(extractDriveFileId(input)).toBeNull(),
  );
});

describe("file names", () => {
  it("removes folders, control and reserved characters", () => {
    expect(sanitizeFilename('..\\..\\evil/dir/My: "Book"?.pdf')).toBe("My Book.pdf");
    expect(sanitizeFilename("a\r\nb.txt")).toBe("ab.txt");
  });
  it("falls back when nothing is left, and keeps the extension when shortening", () => {
    expect(sanitizeFilename("..")).toBe("book");
    expect(sanitizeFilename("")).toBe("book");
    const long = sanitizeFilename("x".repeat(300) + ".epub");
    expect(long).toHaveLength(120);
    expect(long.endsWith(".epub")).toBe(true);
  });
  it("reads names from Content-Disposition", () => {
    expect(filenameFromDisposition(`attachment; filename="a b.pdf"`)).toBe("a b.pdf");
    expect(filenameFromDisposition(`attachment; filename="x.pdf"; filename*=UTF-8''%E0%A4%95.pdf`)).toBe("क.pdf");
    expect(filenameFromDisposition(null)).toBeNull();
  });
});

describe("allowDriveRequest", () => {
  beforeEach(resetDriveLimits);
  it("stops after the limit and recovers after a minute", () => {
    for (let i = 0; i < DRIVE_LIMIT; i++) expect(allowDriveRequest("u1", 1000)).toBe(true);
    expect(allowDriveRequest("u1", 1000)).toBe(false);
    expect(allowDriveRequest("u2", 1000)).toBe(true);
    expect(allowDriveRequest("u1", 61_001)).toBe(true);
  });
});

describe("GET /api/drive", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    resetDriveLimits();
    h.reader = { id: "u1" };
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refuses a signed-out visitor without calling Google", async () => {
    h.reader = null;
    expect((await call(ID)).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects links that aren't Drive links", async () => {
    expect((await call("https://example.com/x")).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("limits how often a reader can download", async () => {
    fetchMock.mockImplementation(async () => new Response("hello", { headers: { "content-type": "text/plain" } }));
    for (let i = 0; i < DRIVE_LIMIT; i++) expect((await call(ID)).status).toBe(200);
    expect((await call(ID)).status).toBe(429);
  });

  it("streams a public file with a clean name", async () => {
    fetchMock.mockResolvedValue(new Response("hello", { headers: { "content-type": "text/plain", "content-disposition": `attachment; filename="../a?.txt"` } }));
    const response = await call(`https://drive.google.com/file/d/${ID}/view`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("hello");
    expect(response.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''a.txt");
    expect(String(fetchMock.mock.calls[0][0])).toContain(`drive.google.com/uc?export=download&id=${ID}`);
    expect(fetchMock.mock.calls[0][1].headers).toBeUndefined();
  });

  it("uses the Drive API with the token when one is sent", async () => {
    fetchMock.mockResolvedValue(new Response("hi", { headers: { "content-type": "application/pdf" } }));
    await call(ID, { "x-google-token": "tok" });
    expect(String(fetchMock.mock.calls[0][0])).toContain(`googleapis.com/drive/v3/files/${ID}?alt=media`);
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: "Bearer tok" });
  });

  it("exports Google Docs as PDF when doc query param is present", async () => {
    fetchMock.mockResolvedValue(new Response("pdf-data", { headers: { "content-type": "application/pdf" } }));
    const req = new Request(`http://localhost/api/drive?url=${encodeURIComponent(ID)}&doc=1`, { headers: { "x-google-token": "tok" } });
    await GET(req);
    expect(String(fetchMock.mock.calls[0][0])).toContain(`googleapis.com/drive/v3/files/${ID}/export?mimeType=application/pdf`);
  });

  it("refuses a file that says it is over 30 MB", async () => {
    fetchMock.mockResolvedValue(new Response("x", { headers: { "content-type": "application/pdf", "content-length": String(31 * 1024 * 1024) } }));
    expect((await call(ID)).status).toBe(413);
  });

  it("cuts off a stream that grows past 30 MB without saying so", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 40) controller.enqueue(chunk);
        else controller.close();
      },
    });
    fetchMock.mockResolvedValue(new Response(body, { headers: { "content-type": "application/pdf" } }));
    const response = await call(ID);
    expect(response.status).toBe(200);
    await expect(response.arrayBuffer()).rejects.toThrow();
  });

  it.each([
    [404, 404],
    [403, 403],
    [401, 403],
    [429, 429],
    [500, 502],
  ])("maps Google's %i to %i", async (from, to) => {
    fetchMock.mockResolvedValue(new Response("no", { status: from }));
    expect((await call(ID)).status).toBe(to);
  });

  it("explains a web page that comes back instead of the file", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { headers: { "content-type": "text/html; charset=utf-8" } }));
    const response = await call(ID);
    expect(response.status).toBe(403);
    expect((await response.json()).message).toContain("isn't shared");
  });

  it("hides the cause when Google can't be reached", async () => {
    fetchMock.mockRejectedValue(new Error("getaddrinfo ENOTFOUND internal.host"));
    const response = await call(ID);
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("internal.host");
  });
});

describe("downloadDriveFile", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("rejects invalid links before fetching", async () => {
    await expect(downloadDriveFile("https://example.com/not-drive")).rejects.toThrow("Google Drive link");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches via /api/drive and returns a File with disposition name", async () => {
    fetchMock.mockResolvedValue(
      new Response("pdf-content", {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": `attachment; filename="story.pdf"`,
        },
      }),
    );
    const file = await downloadDriveFile(`https://drive.google.com/file/d/${ID}/view`);
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe("story.pdf");
    expect(file.type).toBe("application/pdf");
    expect(await file.text()).toBe("pdf-content");
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/drive?url=${encodeURIComponent(`https://drive.google.com/file/d/${ID}/view`)}`);
    expect(fetchMock.mock.calls[0][1].headers).toEqual({});
  });

  it("passes x-google-token header when token is supplied", async () => {
    fetchMock.mockResolvedValue(
      new Response("epub-content", {
        headers: {
          "content-type": "application/epub+zip",
          "content-disposition": `attachment; filename="book.epub"`,
        },
      }),
    );
    await downloadDriveFile(ID, "my-google-token");
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ "x-google-token": "my-google-token" });
  });

  it("infers extension when missing in disposition name", async () => {
    fetchMock.mockResolvedValue(
      new Response("pdf-bytes", {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": `attachment; filename="my-doc"`,
        },
      }),
    );
    const file = await downloadDriveFile(ID);
    expect(file.name).toBe("my-doc.pdf");
  });

  it("throws message from server error JSON", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: "Custom Drive error" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(downloadDriveFile(ID)).rejects.toThrow("Custom Drive error");
  });

  it("handles standard HTTP status error fallbacks", async () => {
    fetchMock.mockResolvedValue(new Response("Not Found", { status: 404 }));
    await expect(downloadDriveFile(ID)).rejects.toThrow("Google Drive can't find that file.");
  });
});
