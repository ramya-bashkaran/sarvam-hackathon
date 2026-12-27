import type { PageBlock } from "./layout";
import type { BookFormat, ParsedBook, PdfPages, RawBook } from "./types";
import { BookError } from "./types";
import { finishBook } from "./text";

export { BookError } from "./types";
export type { BookFormat, BookLanguage, ParagraphStyle, ParsedBook, ParsedChapter, PdfPages } from "./types";

export const ACCEPTED_FILES = ".pdf,.epub,.txt,.docx";
export const MAX_FILE_BYTES = 30 * 1024 * 1024;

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
  try {
    return { ...finishBook(raw, format, file.name), ...(raw.pdf && { pdf: raw.pdf }) };
  } catch (error) {
    // Old fonts can hide the letters of a PDF that looks fine. Its pages can still be read as pictures.
    if (raw.pdf && error instanceof BookError && error.code === "unreadable") throw new BookError("scanned", { ...raw.pdf, pages: raw.pdf.pages.map(() => []) });
    throw error;
  }
}

/** Puts pages that were read again back in their place, and builds the chapters afresh. */
export async function withPages(pdf: PdfPages, read: Map<number, PageBlock[]>, filename: string, untidy: number[] = []): Promise<ParsedBook> {
  const { toChapters } = await import("./pdf");
  const next = { ...pdf, pages: pdf.pages.map((blocks, i) => read.get(i + 1) ?? blocks) };
  const book = finishBook({ ...next, chapters: toChapters(next.pages, next.bookmarks), untidyPages: untidy.filter((n) => !read.has(n)) }, "pdf", filename);
  return { ...book, pdf: next };
}

/** Photographed pages, in order, become one chapter. */
export async function chapterFromPages(pages: PageBlock[][], title: string): Promise<ParsedBook> {
  const { flow, withoutTitle } = await import("./pdf");
  const all = flow(pages);
  const own = all[0]?.style === "heading" ? all[0].text : "";
  return finishBook({ chapters: [{ title: own || title, paragraphs: withoutTitle(all, own) }] }, "photo", title);
}
