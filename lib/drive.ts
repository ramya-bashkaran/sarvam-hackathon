const ID = /^[A-Za-z0-9_-]{10,100}$/;
const DRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com"]);

/** Takes a Google Drive link or a bare file ID and returns the file ID, or null when it is neither. */
export function extractDriveFileId(input: string): string | null {
  const text = input.trim();
  if (ID.test(text)) return text;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !DRIVE_HOSTS.has(url.hostname)) return null;
  const candidate = /\/d\/([^/?#]+)/.exec(url.pathname)?.[1] ?? url.searchParams.get("id");
  return candidate && ID.test(candidate) ? candidate : null;
}

/** Makes a file name safe to send in a header and to save: no folders, no control or reserved characters. */
export function sanitizeFilename(name: string, fallback = "book"): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f"*:<>?|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "");
  if (!cleaned) return fallback;
  if (cleaned.length <= 120) return cleaned;
  const extension = /\.[A-Za-z0-9]{1,8}$/.exec(cleaned)?.[0] ?? "";
  return cleaned.slice(0, 120 - extension.length) + extension;
}

/** Reads the file name out of a Content-Disposition header, if there is one. */
export function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      /* fall through to the plain name */
    }
  }
  return /filename\s*=\s*"([^"]*)"/.exec(header)?.[1] ?? /filename\s*=\s*([^;]+)/.exec(header)?.[1]?.trim() ?? null;
}

export const DRIVE_LIMIT = 10;
export const DRIVE_WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

/** Lets each reader make DRIVE_LIMIT downloads per minute. Counts live in this server's memory. */
export function allowDriveRequest(key: string, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((time) => now - time < DRIVE_WINDOW_MS);
  if (recent.length >= DRIVE_LIMIT) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 1000) {
    for (const [other, times] of hits) if (times.every((time) => now - time >= DRIVE_WINDOW_MS)) hits.delete(other);
  }
  return true;
}

export function resetDriveLimits() {
  hits.clear();
}

/** Where Google serves the bytes. A token means the reader's own Drive; no token means a public link. */
export function driveDownloadUrl(id: string, withToken: boolean, isDoc = false): string {
  if (isDoc && withToken) {
    return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/export?mimeType=application/pdf`;
  }
  return withToken
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`
    : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
}

/** Downloads a file from Google Drive through the server proxy and returns a browser File ready for parseBook(). */
export async function downloadDriveFile(urlOrId: string, token?: string | null, isDoc = false): Promise<File> {
  const id = extractDriveFileId(urlOrId);
  if (!id) throw new Error("That doesn't look like a Google Drive link.");

  const headers: Record<string, string> = {};
  if (token) headers["x-google-token"] = token;

  const query = new URLSearchParams({ url: urlOrId.trim() });
  if (isDoc) query.set("doc", "1");

  const response = await fetch(`/api/drive?${query.toString()}`, { headers });
  if (!response.ok) {
    let message = "Could not download file from Google Drive.";
    try {
      const data = (await response.json()) as { message?: string; problem?: string; error?: string };
      message = data.message || data.problem || data.error || message;
    } catch {
      if (response.status === 404) message = "Google Drive can't find that file.";
      else if (response.status === 403) message = "You don't have access to that file. Share it with anyone who has the link, or connect your Google account.";
      else if (response.status === 413) message = "That file is over 30 MB, which is more than Readora can open.";
    }
    throw new Error(message);
  }

  const disp = response.headers.get("content-disposition");
  let name = sanitizeFilename(filenameFromDisposition(disp) ?? "drive-book");
  const blob = await response.blob();
  if (!/\.[a-zA-Z0-9]{2,5}$/.test(name)) {
    if (blob.type.includes("pdf")) name += ".pdf";
    else if (blob.type.includes("epub")) name += ".epub";
    else if (blob.type.includes("text/plain")) name += ".txt";
    else if (blob.type.includes("wordprocessingml") || blob.type.includes("docx")) name += ".docx";
  }

  return new File([blob], name, { type: blob.type || "application/octet-stream" });
}
