import type { ParsedChapter, RawBook } from "./types";
import { BookError } from "./types";
import { isChapterHeading, splitByLength, splitIntoChapters } from "./text";

interface Line {
  text: string;
  x: number;
  y: number;
  height: number;
}

type PdfLib = typeof import("pdfjs-dist");

async function loadPdfLib(): Promise<PdfLib> {
  if (process.env.VITEST) return (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as PdfLib;
  const lib = await import("pdfjs-dist");
  lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return lib;
}

/** Repeated headers and footers, with page numbers treated as equal. */
function runningText(pages: Line[][]): Set<string> {
  if (pages.length < 4) return new Set();
  const counts = new Map<string, number>();
  for (const lines of pages) {
    const edges = new Set([lines[0], lines[1], lines[lines.length - 1]].filter(Boolean).map((l) => fingerprint(l.text)));
    edges.forEach((edge) => counts.set(edge, (counts.get(edge) ?? 0) + 1));
  }
  return new Set([...counts].filter(([, n]) => n >= Math.max(3, pages.length * 0.3)).map(([text]) => text));
}

function fingerprint(text: string): string {
  return text.replace(/\d+/g, "#").trim().toLowerCase();
}

function joinLines(a: string, b: string): string {
  if (/\p{Ll}-$/u.test(a) && /^\p{Ll}/u.test(b)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

interface Layout {
  lineGap: number;
  lineLength: number;
}

/** The book's normal line spacing and length. Measured across all pages, because short pages mislead. */
function measure(pages: Line[][]): Layout {
  const gaps = new Map<number, number>();
  for (const lines of pages) {
    lines.slice(1).forEach((line, i) => {
      const gap = Math.round(lines[i].y - line.y);
      if (gap > 0) gaps.set(gap, (gaps.get(gap) ?? 0) + 1);
    });
  }
  // The smallest common gap. Dialogue has more paragraph gaps than line gaps, so the most frequent one can be wrong.
  const total = [...gaps.values()].reduce((sum, n) => sum + n, 0);
  const lineGap = Math.min(...[...gaps].filter(([, n]) => n >= total * 0.15).map(([gap]) => gap), Infinity);
  const lengths = pages.flat().map((l) => l.text.length).sort((a, b) => a - b);
  return { lineGap, lineLength: lengths[Math.floor(lengths.length * 0.7)] ?? 0 };
}

/** Rebuilds paragraphs from lines, using gaps, indents and short last lines. */
function toParagraphs(lines: Line[], { lineGap: usualGap, lineLength: usualLength }: Layout): string[] {
  if (!lines.length) return [];
  const left = Math.min(...lines.map((l) => l.x));

  const paragraphs: string[] = [];
  let current = "";
  lines.forEach((line, i) => {
    const previous = lines[i - 1];
    const starts =
      !previous ||
      isChapterHeading(line.text) ||
      isChapterHeading(previous.text) ||
      previous.y - line.y > usualGap * 1.4 ||
      (line.x - left > line.height * 0.8 && previous.x - left <= line.height * 0.8) ||
      (previous.text.length < usualLength * 0.7 && /[.?!”"’।]$/.test(previous.text));
    if (starts && current) {
      paragraphs.push(current);
      current = "";
    }
    current = current ? joinLines(current, line.text) : line.text;
  });
  if (current) paragraphs.push(current);
  return paragraphs;
}

export async function readPdf(bytes: Uint8Array): Promise<RawBook> {
  const lib = await loadPdfLib();
  // pdf.js takes over the buffer it is given, so pass a copy.
  const task = lib.getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 } as Parameters<PdfLib["getDocument"]>[0]);
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (error) {
    throw new BookError((error as Error)?.name === "PasswordException" ? "locked" : "unreadable");
  }

  try {
    if (doc.numPages > 3000) throw new BookError("too_long");
    const pages: Line[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const lines: Line[] = [];
      let current: Line | null = null;
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const [, , , , x, y] = item.transform as number[];
        if (current && Math.abs(current.y - y) < Math.max(item.height, current.height) * 0.5) {
          current.text += item.str;
          current.height = Math.max(current.height, item.height);
        } else if (item.str.trim()) {
          current = { text: item.str, x, y, height: item.height || 10 };
          lines.push(current);
        }
      }
      pages.push(lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() })).filter((l) => l.text));
      page.cleanup();
    }

    const characters = pages.flat().reduce((sum, l) => sum + l.text.length, 0);
    if (characters / doc.numPages < 25) throw new BookError("scanned");

    const running = runningText(pages);
    const body = pages.map((lines) =>
      lines.filter((l, i) => {
        const edge = i < 2 || i === lines.length - 1;
        return !(edge && (running.has(fingerprint(l.text)) || /^[-–\s]*\d{1,4}[-–\s]*$/.test(l.text)));
      }),
    );
    const layout = measure(body);
    const pageParagraphs = body.map((lines) => toParagraphs(lines, layout));

    const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
    const title = info?.Title && !/^(untitled|microsoft word)|\.(docx?|indd|pdf|qxd)$/i.test(info.Title) ? info.Title : "";
    return {
      title,
      author: info?.Author ?? "",
      chapters: (await fromOutline(doc, pageParagraphs)) ?? fromText(pageParagraphs),
    };
  } finally {
    await task.destroy();
  }
}

/** Joins paragraphs that run across a page break. */
function flow(pages: string[][]): string[] {
  const out: string[] = [];
  for (const page of pages) {
    page.forEach((paragraph, i) => {
      const last = out[out.length - 1];
      if (i === 0 && last && !isChapterHeading(last) && !isChapterHeading(paragraph) && !/[.?!:”"’।]$/.test(last)) {
        out[out.length - 1] = joinLines(last, paragraph);
      } else {
        out.push(paragraph);
      }
    });
  }
  return out;
}

function fromText(pages: string[][]): ParsedChapter[] {
  const chapters = splitIntoChapters(flow(pages));
  return chapters.length ? chapters : splitByLength(flow(pages));
}

async function fromOutline(
  doc: Awaited<ReturnType<PdfLib["getDocument"]>["promise"]>,
  pages: string[][],
): Promise<ParsedChapter[] | null> {
  const outline = await doc.getOutline().catch(() => null);
  if (!outline || outline.length < 2) return null;
  const starts: { title: string; page: number }[] = [];
  for (const entry of outline) {
    try {
      const dest = typeof entry.dest === "string" ? await doc.getDestination(entry.dest) : entry.dest;
      if (!dest) continue;
      const page = typeof dest[0] === "number" ? dest[0] : await doc.getPageIndex(dest[0]);
      const previous = starts[starts.length - 1];
      if (!previous || page > previous.page) starts.push({ title: entry.title, page });
    } catch {
      // A broken bookmark shouldn't stop the book from opening.
    }
  }
  if (starts.length < 2) return null;
  if (starts[0].page > 0) starts.unshift({ title: "Opening", page: 0 });
  return starts.map((start, i) => {
    const paragraphs = flow(pages.slice(start.page, starts[i + 1]?.page));
    const repeated = paragraphs[0]?.toLowerCase().trim() === start.title.toLowerCase().trim();
    return { title: start.title, paragraphs: repeated ? paragraphs.slice(1) : paragraphs };
  });
}
