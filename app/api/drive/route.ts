import { allowDriveRequest, driveDownloadUrl, extractDriveFileId, filenameFromDisposition, sanitizeFilename } from "@/lib/drive";
import { MAX_FILE_BYTES } from "@/lib/books";
import { getReader } from "@/lib/supabase/server";
import { problem } from "@/lib/talk/answer";

export const maxDuration = 60;
const TOO_BIG = "That file is over 30 MB, which is more than Readora can open.";

/** Fetches a Drive file for the browser, which can't call Google Drive directly. Send a Google access token in x-google-token for private files. */
export async function GET(request: Request) {
  const { reader } = await getReader();
  if (!reader) return problem(401, "Sign in first.");
  if (!allowDriveRequest(reader.id)) return problem(429, "Too many Drive downloads. Wait a minute and try again.");

  const reqUrl = new URL(request.url);
  const id = extractDriveFileId(reqUrl.searchParams.get("url") ?? "");
  if (!id) return problem(400, "That doesn't look like a Google Drive link.");
  const token = request.headers.get("x-google-token")?.trim();
  const isDoc = reqUrl.searchParams.get("doc") === "1";

  let upstream: Response;
  try {
    upstream = await fetch(driveDownloadUrl(id, Boolean(token), isDoc), {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal: AbortSignal.timeout(45_000),
    });
  } catch (error) {
    console.error("Reaching Google Drive failed", error);
    return problem(502, "We couldn't reach Google Drive. Try again.");
  }

  if (!upstream.ok) {
    await upstream.body?.cancel();
    if (upstream.status === 404) return problem(404, "Google Drive can't find that file.");
    if (upstream.status === 401 || upstream.status === 403) return problem(403, "You don't have access to that file. Share it with anyone who has the link, or connect your Google account.");
    if (upstream.status === 429) return problem(429, "Google Drive is busy. Try again in a minute.");
    return problem(502, "Google Drive couldn't send that file. Try again.");
  }
  // A public link that needs a sign-in, or a scan warning, comes back as a web page instead of the file.
  if (upstream.headers.get("content-type")?.includes("text/html")) {
    await upstream.body?.cancel();
    return problem(403, "That file isn't shared. Share it with anyone who has the link, or connect your Google account.");
  }
  const declared = Number(upstream.headers.get("content-length"));
  if (declared > MAX_FILE_BYTES) {
    await upstream.body?.cancel();
    return problem(413, TOO_BIG);
  }
  if (!upstream.body) return problem(502, "Google Drive couldn't send that file. Try again.");

  // The length header can be missing or wrong, so the bytes are counted as they pass through.
  let sent = 0;
  const limited = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      sent += chunk.byteLength;
      if (sent > MAX_FILE_BYTES) controller.error(new Error("too_big"));
      else controller.enqueue(chunk);
    },
  });

  const name = sanitizeFilename(filenameFromDisposition(upstream.headers.get("content-disposition")) ?? "");
  const headers = new Headers({
    "Content-Type": upstream.headers.get("content-type") ?? "application/octet-stream",
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    "Cache-Control": "private, no-store",
  });
  if (declared > 0) headers.set("Content-Length", String(declared));
  return new Response(upstream.body.pipeThrough(limited), { headers });
}
