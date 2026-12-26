import type { BookFormat, ParsedBook, RawBook } from "./types";
import { BookError } from "./types";
import { finishBook } from "./text";

export { BookError } from "./types";
export type { BookFormat, BookLanguage, ParagraphStyle, ParsedBook, ParsedChapter } from "./types";

export const ACCEPTED_FILES = ".pdf,.epub,.txt,.docx";
const MAX_FILE_BYTES = 30 * 1024 * 1024;

/** Goes by content first, because file names are often wrong. */
function detectFormat(name: string, bytes: Uint8Array): BookFormat {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  const start = String.fromCharCode(...bytes.slice(0, 1024));
  if (start.includes("%PDF-")) return "pdf";
  if (extension === "pdf" || extension === "epub" || extension === "docx" || extension === "txt") return extension;
  throw new BookError("unsupported");
}

/** Reads a book file entirely in the browser. The file itself is never uploaded. */
export async function parseBook(file: { name: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<ParsedBook> {
  if (file.size > MAX_FILE_BYTES) throw new BookError("too_big");
  if (file.size === 0) throw new BookError("empty");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = detectFormat(file.name, bytes);

  // Each reader loads only when it's needed, so the library page stays light.
  let raw: RawBook;
  try {
    if (format === "pdf") raw = await (await import("./pdf")).readPdf(bytes);
    else if (format === "epub") raw = await (await import("./epub")).readEpub(bytes);
    else if (format === "docx") raw = await (await import("./docx")).readDocx(bytes);
    else raw = (await import("./txt")).readTxt(bytes);
  } catch (error) {
    if (error instanceof BookError) throw error;
    console.error("Could not read this book", error);
    throw new BookError("unreadable");
  }
  return finishBook(raw, format, file.name);
}
