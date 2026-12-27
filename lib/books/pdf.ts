import type { Block, Bookmark, RawBook, RawChapter } from "./types";
import { BookError } from "./types";
import { compact, continues, dropRunningText, joinLines, measure, pageQuality, readPage, toBlocks, type PageBlock, type Piece } from "./layout";
import { foldContents, splitAtNumbers } from "./frame";
import { countWords, isChapterHeading, splitByLength, splitIntoChapters, textOf } from "./text";

type PdfLib = typeof import("pdfjs-dist");
type PdfDocument = Awaited<ReturnType<PdfLib["getDocument"]>["promise"]>;

/** Chapters longer than this are cut into parts. */
const LONG_CHAPTER = 9000;

export async function loadPdfLib(): Promise<PdfLib> {
  if (process.env.VITEST) return (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as PdfLib;
  const lib = await import("pdfjs-dist");
  lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return lib;
}

async function readPieces(doc: PdfDocument, n: number): Promise<Piece[]> {
  const page = await doc.getPage(n);
  const content = await page.getTextContent();
  const pieces: Piece[] = [];
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const [a, b, , , x, y] = item.transform as number[];
    // Text printed sideways is a margin note or a stamp, not part of the story.
    if (Math.abs(b) > Math.abs(a)) continue;
    pieces.push({ text: item.str, x, y, width: item.width, height: item.height || 10 });
  }
  page.cleanup();
  return pieces;
}

/** Whether a page with no text shows a picture, which may be a scan. */
async function hasPicture(lib: PdfLib, doc: PdfDocument, n: number): Promise<boolean> {
  const { fnArray } = await (await doc.getPage(n)).getOperatorList();
  const pictures: number[] = [lib.OPS.paintImageXObject, lib.OPS.paintInlineImageXObject, lib.OPS.paintImageMaskXObject];
  return fnArray.some((fn: number) => pictures.includes(fn));
}

export async function openPdf(bytes: Uint8Array): Promise<{ lib: PdfLib; doc: PdfDocument; close: () => Promise<void> }> {
  const lib = await loadPdfLib();
  // pdf.js takes over the buffer it is given, so pass a copy.
  const task = lib.getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 } as Parameters<PdfLib["getDocument"]>[0]);
  try {
    return { lib, doc: await task.promise, close: () => task.destroy() };
  } catch (error) {
    throw new BookError((error as Error)?.name === "PasswordException" ? "locked" : "unreadable");
  }
}

export async function readPdf(bytes: Uint8Array): Promise<RawBook> {
  const { lib, doc, close } = await openPdf(bytes);
  try {
    if (doc.numPages > 3000) throw new BookError("too_long");
    const pages = [];
    let characters = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const pieces = await readPieces(doc, n);
      characters += pieces.reduce((sum, p) => sum + p.text.trim().length, 0);
      pages.push(readPage(pieces));
    }
    const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
    const title = info?.Title && !/^(untitled|microsoft word)|\.(docx?|indd|pdf|qxd)$/i.test(info.Title) ? info.Title : "";
    const about = { title, author: info?.Author ?? "", bookmarks: await readBookmarks(doc) };
    if (characters / doc.numPages < 25) throw new BookError("scanned", { ...about, pages: pages.map(() => []) });

    const body = dropRunningText(pages);
    const measures = measure(body);
    const blocks = body.map((columns) => toBlocks(columns, measures));

    const untidyPages: number[] = [];
    for (const [i, columns] of body.entries()) {
      const quality = pageQuality(columns);
      // A first or last page with no text is nearly always the cover.
      const inside = i > 0 && i < body.length - 1;
      if (quality === "jumbled" || (quality === "empty" && inside && (await hasPicture(lib, doc, i + 1)))) untidyPages.push(i + 1);
    }
    return { title: about.title, author: about.author, chapters: toChapters(blocks, about.bookmarks), untidyPages, pdf: { ...about, pages: blocks } };
  } finally {
    await close();
  }
}

// Chapters -------------------------------------------------------------------

type Outline = NonNullable<Awaited<ReturnType<PdfDocument["getOutline"]>>>;

async function readBookmarks(doc: PdfDocument): Promise<Bookmark[]> {
  const read = async (entries: Outline | null, depth: number): Promise<Bookmark[]> => {
    const found: Bookmark[] = [];
    for (const entry of entries ?? []) {
      const children = depth < 3 ? await read(entry.items as Outline, depth + 1) : [];
      try {
        const dest = typeof entry.dest === "string" ? await doc.getDestination(entry.dest) : entry.dest;
        if (!dest) throw new Error("No destination");
        const page = typeof dest[0] === "number" ? dest[0] : await doc.getPageIndex(dest[0]);
        const kind = (dest[1] as { name?: string } | undefined)?.name;
        const top = kind === "XYZ" ? dest[3] : kind === "FitH" || kind === "FitBH" ? dest[2] : null;
        found.push({ title: entry.title, page, top: typeof top === "number" ? top : null, children });
      } catch {
        // A broken bookmark shouldn't stop the book from opening. Its children may still work.
        found.push(...children);
      }
    }
    return found;
  };
  return read(await doc.getOutline().catch(() => null), 1);
}

/** Joins paragraphs that run across a page break. */
export function flow(pages: Block[][]): Block[] {
  const out: Block[] = [];
  for (const page of pages) {
    page.forEach(({ text, style }, i) => {
      const last = out.at(-1);
      if (i === 0 && last && continues(last, { text, style })) last.text = joinLines(last.text, text);
      else out.push({ text, ...(style && { style }) });
    });
  }
  return out;
}

const wordsIn = (chapter: RawChapter) => chapter.paragraphs.reduce((sum, p) => sum + countWords(textOf(p)), 0);

export function toChapters(pages: PageBlock[][], bookmarks: Bookmark[]): RawChapter[] {
  const chapters = fromBookmarks(pages, bookmarks) ?? fromHeadings(pages);
  return foldContents(chapters).flatMap(splitLongChapter);
}

/** The place in the book a bookmark points to: its page, and the block on that page. */
function locate(pages: PageBlock[][], { title, page, top }: Bookmark): number {
  const blocks = pages[page] ?? [];
  const name = compact(title);
  // Titles are often split over two blocks, such as "Chapter 3" and its name.
  const named = blocks.findIndex((b) => {
    const text = compact(b.text);
    return text.length > 1 && (text === name || (b.style === "heading" && (name.startsWith(text) || name.endsWith(text))));
  });
  if (named >= 0) return named;
  if (top === null) return 0;
  const below = blocks.findIndex((b) => b.y <= top + 2);
  return below < 0 ? blocks.length : below;
}

function fromBookmarks(pages: PageBlock[][], bookmarks: Bookmark[]): RawChapter[] | null {
  interface Start { title: string; page: number; block: number }
  const between = (from: Start, to?: Start) => {
    const last = to?.page ?? pages.length - 1;
    return flow(pages.slice(from.page, last + 1).map((blocks, i) => {
      const page = from.page + i;
      return blocks.slice(page === from.page ? from.block : 0, to && page === to.page ? to.block : undefined);
    }));
  };
  const place = (b: Bookmark): Start => ({ title: b.title, page: b.page, block: locate(pages, b) });
  const after = (a: Start, b?: Start) => !b || a.page > b.page || (a.page === b.page && a.block > b.block);

  /** Uses the next level of bookmarks inside any part that is too long to be one chapter. */
  const expand = (marks: Bookmark[], end?: Start): Start[] => marks.flatMap((mark, i) => {
    const start = place(mark);
    const next = marks[i + 1] ? place(marks[i + 1]) : end;
    if (mark.children.length < 2 || wordsIn({ title: "", paragraphs: between(start, next) }) <= LONG_CHAPTER) return [start];
    const inside = expand(mark.children, next);
    // A part and its first chapter often start in the same place. The chapter's name says more.
    return after(inside[0], start) ? [start, ...inside] : inside;
  });

  const starts = expand(bookmarks).reduce<Start[]>((kept, start) => (after(start, kept.at(-1)) ? [...kept, start] : kept), []);
  if (starts.length < 2) return null;
  if (after(starts[0], { title: "", page: 0, block: 0 })) starts.unshift({ title: "Opening", page: 0, block: 0 });

  return starts.map((start, i) => {
    const paragraphs = between(start, starts[i + 1]);
    return { title: start.title, paragraphs: withoutTitle(paragraphs, start.title) };
  }).filter((chapter) => chapter.paragraphs.length > 0);
}

/** The title is shown above the chapter, so it doesn't need to be the first line too. */
export function withoutTitle(paragraphs: Block[], title: string): Block[] {
  let rest = compact(title);
  let skip = 0;
  while (skip < Math.min(3, paragraphs.length - 1)) {
    const text = compact(paragraphs[skip].text);
    if (!text || !rest.startsWith(text)) break;
    rest = rest.slice(text.length);
    skip++;
  }
  return rest ? paragraphs : paragraphs.slice(skip);
}

/** For PDFs with no bookmarks: named chapters first, then numbered ones, then large headings that open a page. */
function fromHeadings(pages: PageBlock[][]): RawChapter[] {
  const all = flow(pages);
  if (all.some((b) => isChapterHeading(b.text))) return splitIntoChapters(all);
  const numbered = splitAtNumbers(all);
  if (numbered) return numbered;

  const openers = pages.flatMap((blocks, page) => (blocks[0]?.style === "heading" ? [{ page, title: blocks[0].text, height: blocks[0].height }] : []));
  const largest = Math.max(...openers.map((o) => o.height));
  const chapters = openers.filter((o) => o.height > largest * 0.8);
  if (chapters.length < 3) return splitByLength(all);
  const found = chapters.map((c, i) => ({ title: c.title, paragraphs: flow(pages.slice(c.page, chapters[i + 1]?.page)).slice(1) }));
  const before = flow(pages.slice(0, chapters[0].page));
  return [...(before.length ? [{ title: "Opening", paragraphs: before }] : []), ...found].filter((c) => c.paragraphs.length > 0);
}

/** Cuts a very long chapter into parts, at a heading where there is one. */
function splitLongChapter(chapter: RawChapter): RawChapter[] {
  if (wordsIn(chapter) <= LONG_CHAPTER) return [chapter];
  const numbered = splitAtNumbers(chapter.paragraphs, chapter.title);
  if (numbered) return numbered;
  return splitByLength(chapter.paragraphs, 5000).map((part, i) => ({ ...part, title: i ? `${chapter.title}: ${part.title}` : chapter.title }));
}
