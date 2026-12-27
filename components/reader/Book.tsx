"use client";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { ParagraphStyle } from "@/lib/books/types";
import { pageOf, paginate, placeOn, type Page } from "@/lib/pagination";
import type { Annotation } from "@/lib/types";
import { measurer } from "./measure";
import { Passage } from "./Passage";

export interface BookHandle {
  /** Turns to the page that holds this place in a paragraph. */
  show: (paragraph: number, offset: number) => void;
  /** Whether this place is on an open page. */
  shows: (paragraph: number, offset: number) => boolean;
  /** Turns one page on or back, as the buttons do. */
  turn: (by: -1 | 1) => void;
}

interface Props {
  paragraphs: string[];
  styles: Record<string, ParagraphStyle>;
  marks: Annotation[];
  lang?: string;
  startAt: number;
  /** A paragraph the reader was sent to from a link. */
  linked: number | null;
  /** The paragraph being read aloud. */
  spoken: number | null;
  /** Anything besides the page size that changes how tall text is, so the pages are made again. */
  layoutKey: string;
  title: ReactNode;
  end: ReactNode;
  /** The element the reader's text selection is read from. */
  rootRef: RefObject<HTMLDivElement | null>;
  handle: RefObject<BookHandle | null>;
  onPlace: (paragraph: number) => void;
  /** Which paragraphs are on the open pages, told each time they change. */
  onOpen: (paragraphs: number[]) => void;
  /** Turning past the first or last page carries on into the next chapter along, when there is one. */
  onEdge: (direction: -1 | 1) => void;
  hasPrevious: boolean;
  hasNext: boolean;
  /** Which chapter these pages belong to, shown with the page count. */
  chapterLabel: string;
}

/** The page the reader is on. `offset` is where the page starts inside its first paragraph. */
type Place = { kind: "title" | "text" | "end"; paragraph: number; offset: number };
type Leaf = { kind: "title" } | { kind: "end" } | { kind: "text"; page: Page };

/** How many leaves around the open page are drawn. The rest are out of sight. */
const NEAR = 2;
/** Below this width, in pixels, one page shows at a time. */
const TWO_PAGES = 700;

/** A 3D book: a title page, the chapter's text, and a closing page. Each leaf has two sides and turns around the spine. */
export function Book({ paragraphs, styles, marks, lang, startAt, linked, spoken, layoutKey, title, end, rootRef, handle, onPlace, onOpen, onEdge, hasPrevious, hasNext, chapterLabel }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const sizer = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [pages, setPages] = useState<Page[] | null>(null);
  const [single, setSingle] = useState(false);
  const [where, setWhere] = useState<Place>(() => ({ kind: startAt === 0 ? "title" : "text", paragraph: startAt, offset: 0 }));

  // An open panel takes some of the width, so the book measures its own space and not the window.
  useEffect(() => {
    if (!stage.current) return;
    const watch = new ResizeObserver(([entry]) => setSingle(entry.contentRect.width < TWO_PAGES));
    watch.observe(stage.current);
    return () => watch.disconnect();
  }, []);

  // Pages depend on how much text fits, so they are made again when the page size, text size or fonts change.
  useEffect(() => {
    const host = sizer.current;
    if (!host) return;
    let frame = 0;
    const run = () => {
      if (host.clientHeight < 50) return;
      const measure = measurer(host, paragraphs, styles, lang);
      setPages(paginate(paragraphs, host.clientHeight - 1, measure.heightOf, (p) => styles[p] === "heading"));
      measure.done();
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(run);
    };
    const watch = new ResizeObserver(later);
    watch.observe(host);
    document.fonts.addEventListener("loadingdone", later);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      document.fonts.removeEventListener("loadingdone", later);
    };
  }, [paragraphs, styles, lang, layoutKey]);

  const leaves = useMemo<Leaf[]>(() => (pages ? [{ kind: "title" }, ...pages.map((page) => ({ kind: "text" as const, page })), { kind: "end" }] : []), [pages]);
  const count = leaves.length;
  const maxTurned = single ? count - 1 : Math.floor(count / 2);

  // How many leaves are turned. Worked out from the place each time, so it holds when the pages change.
  const open = !pages || where.kind === "title" ? 0 : where.kind === "end" ? count - 1 : pageOf(pages, where.paragraph, where.offset) + 1;
  const turned = Math.min(maxTurned, single ? open : Math.floor((open + 1) / 2));
  /** The page on show. With two, the left one. */
  const first = useCallback((leaf: number) => (leaf === 0 || single ? leaf : leaf * 2 - 1), [single]);
  const current = first(turned);

  const turnTo = useCallback((next: number) => {
    if (!count) return;
    if (next < 0 || next > maxTurned) {
      if (next < 0 ? hasPrevious : hasNext) onEdge(next < 0 ? -1 : 1);
      return;
    }
    const index = first(next);
    const leaf = leaves[index];
    setWhere(leaf.kind === "text" ? { kind: "text", paragraph: leaf.page[0].paragraph, offset: leaf.page[0].start } : { kind: leaf.kind, paragraph: 0, offset: 0 });
    // The closing page counts as the end of the chapter, also when it is the right-hand one.
    const ended = leaf.kind === "end" || (!single && next > 0 && leaves[index + 1]?.kind === "end");
    onPlace(ended ? Math.max(0, paragraphs.length - 1) : leaf.kind === "text" ? placeOn(leaf.page) : 0);
  }, [count, maxTurned, first, leaves, single, paragraphs.length, onPlace, onEdge, hasPrevious, hasNext]);

  useImperativeHandle(handle, () => ({
    show: (paragraph, offset) => {
      setWhere({ kind: "text", paragraph, offset });
      onPlace(paragraph);
    },
    shows: (paragraph, offset) => {
      if (!pages) return false;
      const leaf = pageOf(pages, paragraph, offset) + 1;
      // The title page is alone. After it, two pages lie open.
      return leaf === current || (!single && turned > 0 && leaf === current + 1);
    },
    turn: (by) => turnTo(turned + by),
  }), [onPlace, pages, current, single, turned, turnTo]);

  useEffect(() => {
    const visible = !single && turned > 0 ? [leaves[current], leaves[current + 1]] : [leaves[current]];
    onOpen([...new Set(visible.flatMap((leaf) => (leaf?.kind === "text" ? leaf.page.map((f) => f.paragraph) : [])))]);
  }, [leaves, current, single, turned, onOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if ((event.target as HTMLElement).closest("input, textarea, select, dialog, .panel:not(.side), .pick-bar")) return;
      if (event.key === "ArrowRight" || event.key === "PageDown") turnTo(turned + 1);
      else if (event.key === "ArrowLeft" || event.key === "PageUp") turnTo(turned - 1);
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [turned, turnTo]);

  const showing = leaves[current];
  const label = !showing ? "Opening the book…" : showing.kind === "text" ? `${single ? "Page" : `${chapterLabel}, page`} ${current} of ${count - 2}` : showing.kind === "title" ? chapterLabel : `End of ${chapterLabel.replace(/^Chapter/, "chapter")}`;
  const leafCount = single ? count : Math.ceil(count / 2);
  const near = Array.from({ length: leafCount }, (_, j) => j).filter((j) => Math.abs(j - turned) <= NEAR);
  const edge = turned === 0 ? "start" : !single && count % 2 === 0 && turned === maxTurned ? "end" : undefined;

  function face(index: number, side: "front" | "back", visible: boolean) {
    const leaf = leaves[index];
    return (
      <div className={`face ${side}${leaf?.kind === "title" ? " atmosphere" : ""}`} inert={!visible}>
        {leaf?.kind === "title" && <div className="page-body page-title">{title}</div>}
        {leaf?.kind === "end" && <div className="page-body page-end">{end}</div>}
        {leaf?.kind === "text" && (
          <>
            <div className="page-body book-text" lang={lang}>
              {leaf.page.map((f) => <Passage key={`${f.paragraph}-${f.start}`} index={f.paragraph} text={paragraphs[f.paragraph]} start={f.start} end={f.end} kind={styles[f.paragraph]} marks={marks} lang={lang} linked={linked === f.paragraph} spoken={spoken === f.paragraph} />)}
            </div>
            <span className="folio" aria-hidden="true">{index}</span>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      className="book-stage" ref={stage} data-single={single || undefined}
      onPointerDown={(e) => { swipe.current = e.pointerType === "mouse" ? null : { x: e.clientX, y: e.clientY }; }}
      onPointerCancel={() => { swipe.current = null; }}
      onPointerUp={(e) => {
        const from = swipe.current;
        swipe.current = null;
        if (!from || Math.abs(e.clientY - from.y) > 60 || Math.abs(e.clientX - from.x) < 50 || document.getSelection()?.toString()) return;
        turnTo(turned + (e.clientX < from.x ? 1 : -1));
      }}
    >
      <div className="book-frame" ref={rootRef}>
        <div className="book-sizer" aria-hidden="true"><div className="face front"><div className="page-body book-text" ref={sizer} lang={lang} /></div></div>
        <div className="book" data-edge={edge}>
          {near.map((j) => (
            <div key={j} className={j < turned ? "leaf flipped" : "leaf"} style={{ zIndex: j < turned ? j : leafCount - j }}>
              {face(single ? j : j * 2, "front", j === turned)}
              {!single && face(j * 2 + 1, "back", j === turned - 1)}
            </div>
          ))}
        </div>
      </div>
      <div className="book-controls">
        <button className="button quiet" disabled={turned <= 0 && !hasPrevious} onClick={() => turnTo(turned - 1)}>{turned <= 0 && hasPrevious ? "Previous chapter" : "Previous page"}</button>
        <span className="page-count" role="status">{label}</span>
        <button className="button quiet" disabled={!count || (turned >= maxTurned && !hasNext)} onClick={() => turnTo(turned + 1)}>{count > 0 && turned >= maxTurned && hasNext ? "Next chapter" : "Next page"}</button>
      </div>
    </div>
  );
}
