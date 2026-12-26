import type { Block, ParagraphStyle } from "./types";
import { isPrintedOrder, toTypedOrder } from "./tamil";
import { countingUp, gapsBetween, loneNumber } from "./frame";
import { isChapterHeading } from "./text";
import { compact } from "./words";

export { compact };

/** A run of text with its place on the page. As in a PDF, y grows upwards. */
export interface Piece {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Line {
  /** Pieces with wide gaps between them, such as the cells of a table row. */
  cells: { text: string; x: number }[];
  text: string;
  x: number;
  right: number;
  y: number;
  height: number;
  /** The line is only a number, and starts a chapter. */
  chapter?: boolean;
}

/** Lines that read straight down: a whole page, or one column of it. */
export type Column = Line[];

export interface PageBlock extends Block {
  /** Where the block starts on the page, and how tall its letters are. */
  y: number;
  height: number;
}

export type PageQuality = "fine" | "jumbled" | "empty";

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const letters = (text: string) => text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;

// Lines ----------------------------------------------------------------------

const allSingle = (text: string) => /^\S(\s+\S)+$/u.test(text.trim());

/** Joins letters that were printed with spaces between them, as in "C H A P T E R". */
function closeUp(row: Piece[]): Piece[] {
  const spaced = row.some((p) => /^\p{L}(\s+\p{L}){2,}$/u.test(p.text.trim()));
  return spaced ? row.map((p) => (allSingle(p.text) ? { ...p, text: p.text.replace(/\s+/g, "") } : p)) : row;
}

/** Puts a large first letter on the line it starts, and lines beside it back at the margin. */
function settleDropCaps(pieces: Piece[]): Piece[] {
  const usual = median(pieces.filter((p) => p.text.trim().length > 3).map((p) => p.height));
  const moved = new Map<Piece, Piece>();
  for (const cap of pieces) {
    if (!usual || cap.height < usual * 1.8 || !/^["“‘']?\p{Lu}$/u.test(cap.text.trim())) continue;
    const beside = pieces.filter((p) =>
      p !== cap && p.height < cap.height * 0.6 && p.x >= cap.x + cap.width * 0.5 && p.x < cap.x + cap.width + usual * 2 &&
      p.y >= cap.y - usual * 0.5 && p.y < cap.y + cap.height);
    if (!beside.length) continue;
    const first = beside.reduce((a, b) => (b.y > a.y ? b : a));
    // The letter ends where its word goes on, so no space is added inside the word.
    moved.set(cap, { ...cap, y: first.y, height: first.height, width: first.x - cap.x });
    beside.filter((p) => p !== first).forEach((p) => moved.set(p, { ...p, x: cap.x, width: p.x + p.width - cap.x }));
  }
  return pieces.map((p) => moved.get(p) ?? p);
}

const RAISED = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** Shows note numbers as ¹², so they don't look like part of the sentence. */
function raiseNotes(row: Piece[], y: number, height: number): Piece[] {
  return row.map((p, i) => {
    const small = i > 0 && p.height < height * 0.8 && p.y > y + height * 0.15 && /^\s*\d{1,3}\s*$/.test(p.text);
    if (!small) return p;
    const before = row[i - 1];
    const x = before.x + before.width;
    return { ...p, text: p.text.trim().replace(/\d/g, (d) => RAISED[Number(d)]), x, width: p.x + p.width - x };
  });
}

/** Pieces that share a baseline. Small raised numbers join the line they sit on. */
function toRows(pieces: Piece[]): Piece[][] {
  const rows: { y: number; height: number; pieces: Piece[] }[] = [];
  for (const piece of [...pieces].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && Math.abs(row.y - piece.y) < Math.max(row.height, piece.height) * 0.5) {
      row.pieces.push(piece);
      if (piece.height > row.height) Object.assign(row, { y: piece.y, height: piece.height });
    } else {
      rows.push({ y: piece.y, height: piece.height, pieces: [piece] });
    }
  }
  return rows.map((row) => raiseNotes(closeUp(row.pieces.sort((a, b) => a.x - b.x)), row.y, row.height));
}

/** Cuts a row wherever the gap is too wide to be a space between words. */
function toSegments(row: Piece[]): Line[] {
  const segments: Line[] = [];
  let inside: Piece[] = [];
  const close = () => {
    const text = inside.reduce((all, piece, i) => {
      const before = inside[i - 1];
      const gap = before ? piece.x - (before.x + before.width) : 0;
      const space = before && gap > Math.min(before.height, piece.height) * 0.12 && !/\s$/.test(all) && !/^\s/.test(piece.text);
      return all + (space ? " " : "") + piece.text;
    }, "").replace(/\s+/g, " ").trim();
    if (text) {
      const last = inside[inside.length - 1];
      // The size most of the letters have. A raised note number shouldn't change it.
      const main = inside.reduce((a, b) => (b.text.length > a.text.length ? b : a));
      segments.push({ cells: [{ text, x: inside[0].x }], text, x: inside[0].x, right: last.x + last.width, y: main.y, height: main.height });
    }
    inside = [];
  };
  for (const piece of row) {
    const before = inside[inside.length - 1];
    if (before && piece.x - (before.x + before.width) > Math.max(before.height, piece.height) * 1.4) close();
    inside.push(piece);
  }
  close();
  return segments;
}

/** Puts segments that share a baseline back on one line. */
function toLines(segments: Line[]): Line[] {
  const lines: Line[] = [];
  for (const segment of [...segments].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.at(-1);
    if (line && Math.abs(line.y - segment.y) < Math.max(line.height, segment.height) * 0.5) {
      const cells = [...line.cells, ...segment.cells].sort((a, b) => a.x - b.x);
      Object.assign(line, {
        cells, text: cells.map((c) => c.text).join(" "),
        x: Math.min(line.x, segment.x), right: Math.max(line.right, segment.right), height: Math.max(line.height, segment.height),
      });
    } else {
      lines.push({ ...segment, cells: [...segment.cells] });
    }
  }
  return lines;
}

/** Finds an empty strip running down the page with a real column of text on each side. */
function findGutter(segments: Line[]): number | null {
  if (segments.length < 10) return null;
  const left = Math.min(...segments.map((s) => s.x));
  const right = Math.max(...segments.map((s) => s.right));
  const width = right - left;
  let best: { x: number; crossing: number } | null = null;
  for (let part = 0.25; part <= 0.75; part += 0.01) {
    const x = left + width * part;
    const crossing = segments.filter((s) => s.x < x && s.right > x).length;
    if (!best || crossing < best.crossing || (crossing === best.crossing && Math.abs(part - 0.5) < Math.abs((best.x - left) / width - 0.5))) best = { x, crossing };
  }
  if (!best || best.crossing > segments.length * 0.25) return null;
  const sides = [segments.filter((s) => s.right <= best.x), segments.filter((s) => s.x >= best.x)];
  // Table cells leave most of their column empty. Lines of a real column nearly fill it.
  const full = sides.every((side) => {
    if (side.length < 5) return false;
    const from = Math.min(...side.map((s) => s.x));
    const to = Math.max(...side.map((s) => s.right));
    return to - from > width * 0.15 && side.filter((s) => s.right - s.x > (to - from) * 0.7).length >= side.length * 0.5;
  });
  if (!full) return null;
  const span = (side: Line[]) => [Math.min(...side.map((s) => s.y)), Math.max(...side.map((s) => s.y))];
  const [a, b] = sides.map(span);
  return Math.min(a[1], b[1]) > Math.max(a[0], b[0]) ? best.x : null;
}

function toColumns(segments: Line[]): Column[] {
  const gutter = findGutter(segments);
  if (gutter === null) return segments.length ? [toLines(segments)] : [];
  const columns: Column[] = [];
  let band: Line[] = [];
  const close = () => {
    columns.push(...toColumns(band.filter((s) => s.right <= gutter)), ...toColumns(band.filter((s) => s.x >= gutter)));
    band = [];
  };
  let across: Line[] = [];
  const closeAcross = () => {
    if (across.length) columns.push(toLines(across));
    across = [];
  };
  // A title across the page ends the columns above it and starts new ones below.
  for (const segment of [...segments].sort((a, b) => b.y - a.y || a.x - b.x)) {
    if (segment.x < gutter && segment.right > gutter) {
      close();
      across.push(segment);
    } else {
      closeAcross();
      band.push(segment);
    }
  }
  closeAcross();
  close();
  return columns;
}

/** Puts a page's text in reading order, whatever order the file stores it in. */
export function readPage(pieces: Piece[]): Column[] {
  const segments = toRows(settleDropCaps(pieces.filter((p) => p.text.trim()))).flatMap(toSegments);
  if (isPrintedOrder(segments.map((s) => s.text).join(" "))) {
    for (const segment of segments) {
      segment.text = toTypedOrder(segment.text);
      segment.cells = [{ text: segment.text, x: segment.x }];
    }
  }
  return toColumns(segments);
}

// Headers and footers --------------------------------------------------------

/** "Building Wealth · 37" gives the words and 37. */
function splitNumber(text: string): { words: string; number: number | null } {
  const match = /^\s*(\d{1,4})(?!\d)|(?<!\d)(\d{1,4})\s*$/.exec(text.replace(/[-–—|·•.[\]()\s]+$/, ""));
  const number = match ? Number(match[1] ?? match[2]) : null;
  return { words: compact(number === null ? text : text.replace(String(match![1] ?? match![2]), "")), number };
}

/** Removes page numbers, headers and footers. Each part of a book can have its own header. */
export function dropRunningText(pages: Column[][]): Column[][] {
  const edges = pages.flatMap((columns, page) => {
    const lines = columns.flat().sort((a, b) => b.y - a.y);
    return [...new Set([lines[0], lines[1], lines.at(-2), lines.at(-1)])].filter((l): l is Line => Boolean(l)).map((line) => ({ page, line, ...splitNumber(line.text) }));
  });
  const near = (a: Line, b: Line) => Math.abs(a.y - b.y) < 5;

  // Printed page numbers run in step with the pages, so their difference is the same all through.
  const steps = new Map<number, number>();
  for (const { page, number } of edges) if (number !== null) steps.set(number - page, (steps.get(number - page) ?? 0) + 1);
  const [step, count] = [...steps].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  const numbered = count >= Math.max(3, pages.length * 0.2);

  // Numbers standing alone that count up slowly are chapters. Page numbers count up on every page.
  const { body } = measure(pages);
  const alone = pages.flatMap((columns, page) => columns.flat().flatMap((line) => {
    const value = loneNumber(line.text);
    return value && !(numbered && value - page === step) ? [{ value, at: page, line }] : [];
  }));
  const chapters = countingUp(alone, (chain) => gapsBetween(chain) >= 2 || chain.every(({ line }) => line.height >= body * 1.18));
  for (const { line } of chapters) line.chapter = true;

  const drop = new Set<Line>();
  for (const edge of edges) {
    const { line, words, number, page } = edge;
    if (line.chapter) continue;
    if (/^[-–—\s]*(\d{1,4}|[ivxl]{1,7})[-–—\s]*$/.test(line.text)) drop.add(line);
    else if (numbered && number !== null && number - page === step && line.text.length < 90 && !isChapterHeading(line.text)) drop.add(line);
    else if (words) {
      const exact = isChapterHeading(line.text) ? compact(line.text) : null;
      const same = edges.filter((e) => near(e.line, line) && (exact ? compact(e.line.text) === exact : e.words === words));
      if (new Set(same.map((e) => e.page)).size >= 3) drop.add(line);
    }
  }
  return pages.map((columns) => columns.map((lines) => lines.filter((l) => !drop.has(l))).filter((lines) => lines.length));
}

// Paragraphs -----------------------------------------------------------------

export interface Measures {
  /** The size of ordinary text. */
  body: number;
  lineGap: number;
}

/** Measured across the whole book, because short pages mislead. */
export function measure(pages: Column[][]): Measures {
  const sizes = new Map<number, number>();
  const gaps = new Map<number, number>();
  for (const lines of pages.flat()) {
    lines.forEach((line, i) => {
      const size = Math.round(line.height * 2) / 2;
      sizes.set(size, (sizes.get(size) ?? 0) + line.text.length);
      const gap = i ? Math.round(lines[i - 1].y - line.y) : 0;
      if (gap > 0) gaps.set(gap, (gaps.get(gap) ?? 0) + 1);
    });
  }
  // The smallest common gap. Dialogue has more paragraph gaps than line gaps, so the most frequent one can be wrong.
  const total = [...gaps.values()].reduce((sum, n) => sum + n, 0);
  return {
    body: [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0,
    lineGap: Math.min(...[...gaps].filter(([, n]) => n >= total * 0.15).map(([gap]) => gap), Infinity),
  };
}

export function joinLines(a: string, b: string): string {
  if (/\p{Ll}-$/u.test(a) && /^\p{Ll}/u.test(b)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

/** Many books print the first words of a scene in small capitals: "THE BOY WAS NOT ready to". */
const SMALL_CAPITALS = /^["“‘']?\p{Lu}[\p{Lu}’',.?!;:”\s-]{4,}\s.*\p{Ll}/u;

const BULLET = /^[•●▪■◦‣∙*–—-]\s+(?=\S)/u;
const NUMBERED = /^\(?(\d{1,2}|[a-z])[.)]\s+(?=\S)/u;
const ENDED = /[.?!:”"’)।]$/;

/** Lines whose cells start at the same places, three or more in a row. */
function tableRows(lines: Column): Set<Line> {
  const rows = new Set<Line>();
  let run: Line[] = [];
  const close = () => {
    // A list of chapters with page numbers looks like a table, but reads better as plain lines.
    const contents = run.every((l) => l.cells.length === 2 && /^[\divxl]{1,5}$/.test(l.cells[1].text));
    if (run.length >= 3 && !contents) run.forEach((l) => rows.add(l));
    run = [];
  };
  for (const line of lines) {
    const before = run.at(-1);
    const aligned = before && line.cells.filter((c) => before.cells.some((b) => Math.abs(b.x - c.x) < line.height)).length >= 2;
    if (line.cells.length < 2 || (before && !aligned)) close();
    if (line.cells.length >= 2) run.push(line);
  }
  close();
  return rows;
}

function styleOf(text: string, height: number, body: number, apart: boolean, lineCount: number): ParagraphStyle | undefined {
  const count = letters(text);
  if (count < 2) return undefined;
  if (height >= body * 1.18) return text.length <= 120 && lineCount <= 3 && !/[.!,;”"]$/.test(text) ? "heading" : "quote";
  const capitals = /\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text);
  if (capitals && apart && text.length <= 80 && /\p{Lu}{3}/u.test(text) && lineCount <= 2) return text.endsWith(".") ? undefined : "heading";
  return undefined;
}

/** Rebuilds paragraphs from the lines of one column. */
function columnBlocks(lines: Column, { body, lineGap }: Measures): PageBlock[] {
  const left = Math.min(...lines.map((l) => l.x));
  const right = Math.max(...lines.map((l) => l.right));
  const table = tableRows(lines);
  const blocks: PageBlock[] = [];
  let open: { lines: Line[]; text: string; list: boolean; gapBefore: boolean } | null = null;

  const close = (gapAfter: boolean) => {
    if (!open) return;
    const { lines: used, text, list, gapBefore } = open;
    const height = median(used.map((l) => l.height));
    const style = list ? "list" : isChapterHeading(text) ? undefined : styleOf(text, height, body, gapBefore && gapAfter, used.length);
    blocks.push({ text, ...(style && { style }), y: used[0].y, height });
    open = null;
  };

  lines.forEach((line, i) => {
    const previous = lines[i - 1];
    const gap = previous ? previous.y - line.y : Infinity;
    const wide = gap > Math.max(lineGap, line.height * 0.9) * 1.4;
    if (table.has(line)) {
      close(wide);
      blocks.push({ text: line.cells.map((c) => c.text).join(" | "), style: "row", y: line.y, height: line.height });
      return;
    }
    if (line.chapter) {
      close(true);
      blocks.push({ text: line.text, style: "heading", y: line.y, height: line.height });
      return;
    }
    const list = BULLET.test(line.text) || (NUMBERED.test(line.text) && line.height < body * 1.18);
    const resized = Boolean(previous) && Math.abs(previous.height - line.height) > Math.max(1, Math.min(previous.height, line.height) * 0.12);
    const sameBig = !resized && line.height >= body * 1.18 && gap < line.height * 2;
    const indented = line.x - left > line.height * 0.8;
    const hanging = open?.list && line.x > open.lines[0].x + 1;
    // A sentence that is still going carries on, even when the letters change size.
    const goesOn = Boolean(previous) && resized && !ENDED.test(previous.text) && gap < Math.max(lineGap, previous.height, line.height) * 2 &&
      (/^\p{Ll}/u.test(line.text) || (SMALL_CAPITALS.test(previous.text) && previous.right - left > (right - left) * 0.85));
    const starts =
      !open || !previous || (resized && !goesOn) || list || table.has(previous) ||
      isChapterHeading(line.text) || isChapterHeading(previous.text) ||
      (wide && !sameBig && !goesOn) ||
      (!sameBig && !hanging && !goesOn && indented && previous.x - left <= line.height * 0.8) ||
      (open.list && !hanging) ||
      (!sameBig && previous.right - left < (right - left) * 0.7 && ENDED.test(previous.text));
    if (starts) close(wide || resized);
    if (open) {
      open.lines.push(line);
      open.text = joinLines(open.text, line.text);
    } else {
      open = { lines: [line], text: list ? line.text.replace(BULLET, "• ") : line.text, list, gapBefore: wide || resized };
    }
  });
  close(true);
  // A numbered line on its own, such as "1. Introduction", is a heading and not a list.
  return blocks.map((block, i) => {
    const alone = block.style === "list" && blocks[i - 1]?.style !== "list" && blocks[i + 1]?.style !== "list";
    return alone && NUMBERED.test(block.text) && block.text.length < 70 && !ENDED.test(block.text) ? { ...block, style: "heading" } : block;
  });
}

export function toBlocks(columns: Column[], measures: Measures): PageBlock[] {
  return columns.flatMap((lines, i) => {
    const blocks = columnBlocks(lines, measures);
    // Text often runs on from the foot of one column to the top of the next.
    return blocks.map((block, n) => (n === 0 && i > 0 ? { ...block, runsOn: true } : block));
  }).reduce<PageBlock[]>((all, { runsOn, ...block }: PageBlock & { runsOn?: boolean }) => {
    const last = all.at(-1);
    if (runsOn && last && continues(last, block)) last.text = joinLines(last.text, block.text);
    else all.push({ ...block });
    return all;
  }, []);
}

/** Whether a paragraph was cut by the end of a page or column. */
export function continues(last: Block, next: Block): boolean {
  if (next.style || (last.style && last.style !== "list")) return false;
  if (isChapterHeading(last.text) || isChapterHeading(next.text)) return false;
  return !ENDED.test(last.text) && !(/[\]\d]$/.test(last.text) && /^\p{Lu}/u.test(next.text)) && letters(last.text) > 1;
}

// Quality --------------------------------------------------------------------

/** Spots pages whose text still doesn't read properly, such as formulas, forms and broken fonts. */
export function pageQuality(columns: Column[]): PageQuality {
  const lines = columns.flat();
  const text = lines.map((l) => l.text).join(" ");
  if (text.replace(/\s/g, "").length < 25) return "empty";
  const words = text.split(/\s+/);
  const broken = text.match(/[\ue000-\uf8ff\ufffd\u0000-\u0008]/g)?.length ?? 0;
  const lone = words.filter((w) => /^[\p{L}\p{N}]$/u.test(w) && !/^[aAI]$/.test(w)).length;
  const symbols = words.filter((w) => !/[\p{L}\p{M}\p{N}]/u.test(w)).length;
  const scraps = lines.filter((l) => l.cells.length === 1 && l.text.length < 8).length;
  // Long cells side by side are usually notes or columns that got mixed into the text.
  const mixed = columns.flatMap((c) => [...tableRows(c)]).filter((l) => l.cells.some((cell) => cell.text.length > 45)).length;
  const jumbled =
    mixed >= 3 ||
    broken / text.length > 0.02 ||
    (words.length >= 15 && lone / words.length > 0.2) ||
    (words.length >= 15 && symbols / words.length > 0.3) ||
    (lines.length >= 12 && scraps / lines.length > 0.5);
  return jumbled ? "jumbled" : "fine";
}
