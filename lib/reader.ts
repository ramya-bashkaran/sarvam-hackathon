import type { Annotation } from "./types";

export interface Segment {
  text: string;
  /** The highlight or note covering this text, if any. */
  annotation?: Pick<Annotation, "id" | "kind" | "note">;
}

type Range = Pick<Annotation, "id" | "kind" | "note" | "start_offset" | "end_offset">;

/** Cuts a paragraph into plain and highlighted pieces. Where highlights overlap, the later one wins. */
export function segments(text: string, ranges: Range[]): Segment[] {
  const valid = ranges
    .map((r) => ({ ...r, start_offset: Math.max(0, r.start_offset), end_offset: Math.min(text.length, r.end_offset) }))
    .filter((r) => r.end_offset > r.start_offset);
  if (!valid.length) return [{ text }];
  const cuts = [...new Set([0, text.length, ...valid.flatMap((r) => [r.start_offset, r.end_offset])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => {
    const cover = valid.findLast((r) => r.start_offset <= start && r.end_offset >= cuts[i + 1]);
    return { text: text.slice(start, cuts[i + 1]), ...(cover && { annotation: { id: cover.id, kind: cover.kind, note: cover.note } }) };
  });
}

/** How much of the book is behind the reader, by chapter and place within it. */
export function percentRead(chapter: number, paragraph: number, paragraphCount: number, chapterCount: number): number {
  if (chapterCount <= 0) return 0;
  const within = paragraphCount > 1 ? Math.min(1, paragraph / (paragraphCount - 1)) : 1;
  return Math.max(0, Math.min(100, Math.round(((chapter + within) / chapterCount) * 100)));
}

/** Runs jobs one at a time, in the order they were asked for, so a slow old save can't land on top of a newer one. */
export function inOrder() {
  let last: Promise<void> = Promise.resolve();
  return (job: () => Promise<void>) => (last = last.then(job).catch(() => {}));
}

export interface PickedText {
  paragraph: number;
  start: number;
  end: number;
  quote: string;
}

/** The reader's current selection, split by paragraph. Paragraph elements carry `data-p`. */
export function pickedText(root: HTMLElement, selection: Selection | null): PickedText[] {
  if (!selection || selection.isCollapsed || !selection.rangeCount) return [];
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return [];
  const picked: PickedText[] = [];
  root.querySelectorAll<HTMLElement>("[data-p]").forEach((element) => {
    if (!range.intersectsNode(element)) return;
    const text = element.textContent ?? "";
    const start = element.contains(range.startContainer) ? offsetIn(element, range.startContainer, range.startOffset) : 0;
    const end = element.contains(range.endContainer) ? offsetIn(element, range.endContainer, range.endOffset) : text.length;
    const quote = text.slice(start, end);
    if (quote.trim()) picked.push({ paragraph: Number(element.dataset.p), start, end, quote });
  });
  return picked;
}

function offsetIn(element: HTMLElement, node: Node, offset: number): number {
  const before = document.createRange();
  before.selectNodeContents(element);
  before.setEnd(node, offset);
  return before.toString().length;
}
