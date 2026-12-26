"use client";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { ParagraphStyle } from "@/lib/books/types";
import { pageOf, paginate, type Page } from "@/lib/pagination";
import { segments } from "@/lib/reader";
import type { Annotation } from "@/lib/types";
import { usePhoneFrame } from "@/components/shell/PhoneFrame";
import { measurer } from "./measure";

export interface BookHandle {
  /** Turns to the page that holds this paragraph. */
  show: (paragraph: number) => void;
}

interface Props {
  paragraphs: string[];
  styles: Record<string, ParagraphStyle>;
  /** Highlights, notes and bookmarks in this chapter. */
  marks: Annotation[];
  lang?: string;
  startAt: number;
  /** A paragraph the reader was sent to from a link. */
  linked: number | null;
  /** Anything besides the page size that changes how tall text is, so the pages are made again. */
  layoutKey: string;
  title: ReactNode;
  end: ReactNode;
  /** The element the reader's text selection is read from. */
  rootRef: RefObject<HTMLDivElement | null>;
  handle: RefObject<BookHandle | null>;
  /** Tells the reader where they are, as the first paragraph on the page. */
  onPlace: (paragraph: number) => void;
  /** Turning past the first or last page carries on into the neighbouring chapter, when there is one. */
  onEdge: (direction: -1 | 1) => void;
  hasPrevious: boolean;
  hasNext: boolean;
  /** Which chapter these pages belong to, shown with the page count. */
  chapterLabel: string;
  /** One page in a phone frame. On a narrow screen it is one page with no frame. */
  phone: boolean;
}

/** The page the reader is on: the chapter's title page, a page of text, or the closing page. `offset` is where the page starts inside its first paragraph. */
type Place = { kind: "title" | "text" | "end"; paragraph: number; offset: number };
type Leaf = { kind: "title" } | { kind: "end" } | { kind: "text"; page: Page };

/** How many leaves around the open page are drawn. The rest are out of sight. */
const NEAR = 3;

/** A 3D book. Each leaf has a front and a back and turns around the spine. Narrow screens show one page at a time. */
export function Book({ paragraphs, styles, marks, lang, startAt, linked, layoutKey, title, end, rootRef, handle, onPlace, onEdge, hasPrevious, hasNext, chapterLabel, phone }: Props) {
  const sizer = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [pages, setPages] = useState<Page[] | null>(null);
  const [narrow, setNarrow] = useState(false);
  // The Android phone frame is narrow on a wide window, so the screen size alone would still show a two-page spread.
  const { enabled: framed } = usePhoneFrame();
  const single = narrow || phone || framed;
  const [where, setWhere] = useState<Place>(() => ({ kind: startAt === 0 ? "title" : "text", paragraph: startAt, offset: 0 }));

  useEffect(() => {
    const query = window.matchMedia("(max-width: 44rem)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // Pages depend on how much text fits, so they are made again when the page size, text size or fonts change.
  useEffect(() => {
    const host = sizer.current;
    if (!host) return;
    let frame = 0;
    let gone = false;
    const run = () => {
      if (gone || host.clientHeight < 50) return;
      const measure = measurer(host, paragraphs, styles);
      setPages(paginate(paragraphs, host.clientHeight - 2, measure.heightOf));
      measure.done();
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(run);
    };
    const watch = new ResizeObserver(later);
    watch.observe(host);
    void document.fonts.ready.then(later);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [paragraphs, styles, layoutKey, single]);

  const leaves = useMemo<Leaf[]>(() => (pages ? [{ kind: "title" }, ...pages.map((page) => ({ kind: "text" as const, page })), { kind: "end" }] : []), [pages]);
  const count = leaves.length;
  const maxTurned = single ? count - 1 : Math.floor(count / 2);

  // Where the reader is, as a number of turned leaves. Working it out each time keeps their place when the pages change.
  const indexOfPlace = pages ? (where.kind === "title" ? 0 : where.kind === "end" ? count - 1 : pageOf(pages, where.paragraph, where.offset) + 1) : 0;
  const turned = Math.min(maxTurned, single ? indexOfPlace : Math.floor((indexOfPlace + 1) / 2));
  const current = turned === 0 ? 0 : single ? turned : turned * 2 - 1;

  const placeAt = useCallback((index: number): Place => {
    const leaf = leaves[index];
    if (leaf.kind === "text") return { kind: "text", paragraph: leaf.page[0].paragraph, offset: leaf.page[0].start };
    return { kind: leaf.kind, paragraph: leaf.kind === "title" ? 0 : paragraphs.length - 1, offset: 0 };
  }, [leaves, paragraphs.length]);

  const turnTo = useCallback((next: number) => {
    if (!count || next === turned) return;
    if (next < 0 || next > maxTurned) {
      if (next < 0 ? hasPrevious : hasNext) onEdge(next < 0 ? -1 : 1);
      return;
    }
    const place = placeAt(next === 0 ? 0 : single ? next : next * 2 - 1);
    setWhere(place);
    onPlace(place.paragraph);
  }, [count, maxTurned, turned, single, placeAt, onPlace, onEdge, hasPrevious, hasNext]);

  useImperativeHandle(handle, () => ({
    show: (paragraph) => {
      setWhere({ kind: "text", paragraph, offset: 0 });
      onPlace(paragraph);
    },
  }), [onPlace]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if ((event.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      if (event.key === "ArrowRight") turnTo(turned + 1);
      if (event.key === "ArrowLeft") turnTo(turned - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [turned, turnTo]);

  const showing = leaves[current];
  const label = !showing ? "Opening the book…" : showing.kind === "text" ? `${chapterLabel} · Page ${current} of ${count - 2}` : showing.kind === "title" ? `${chapterLabel} · Start` : `${chapterLabel} · End`;
  const leafCount = pages ? (single ? count : Math.ceil(count / 2)) : 0;
  const near = Array.from({ length: leafCount }, (_, j) => j).filter((j) => Math.abs(j - turned) <= NEAR);
  const edge = turned === 0 ? "start" : !single && count % 2 === 0 && turned === maxTurned ? "end" : undefined;

  function face(index: number | null, side: "front" | "back", visible: boolean) {
    const leaf = index === null ? undefined : leaves[index];
    return (
      <div className={`face ${side}`} inert={!visible} aria-hidden={!visible}>
        {leaf?.kind === "title" && <div className="page-body page-title atmosphere">{title}</div>}
        {leaf?.kind === "end" && <div className="page-body page-end">{end}</div>}
        {leaf?.kind === "text" && (
          <div className="page-body book-text" lang={lang}>
            {leaf.page.map((f) => {
              const here = marks.filter((a) => a.paragraph === f.paragraph);
              const style = styles[f.paragraph];
              return (
                <p
                  key={`${f.paragraph}-${f.start}`} data-p={f.paragraph} data-from={f.start || undefined} data-style={style}
                  role={style === "heading" ? "heading" : undefined} aria-level={style === "heading" ? 2 : undefined}
                  data-linked={(linked === f.paragraph && f.start === 0) || undefined}
                  data-bookmarked={(f.start === 0 && here.some((a) => a.kind === "bookmark")) || undefined}
                >
                  {segments(paragraphs[f.paragraph].slice(f.start, f.end), here, f.start).map((part, n) =>
                    part.annotation ? <mark key={n} data-kind={part.annotation.kind} title={part.annotation.note || undefined}>{part.text}</mark> : <span key={n}>{part.text}</span>,
                  )}
                </p>
              );
            })}
          </div>
        )}
        {leaf?.kind === "text" && <span className="folio" aria-hidden="true">{index}</span>}
      </div>
    );
  }

  return (
    <div
      className="book-stage" data-single={single || undefined} data-phone={(phone && !narrow) || undefined}
      onPointerDown={(e) => { swipe.current = e.pointerType === "mouse" ? null : { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => {
        const from = swipe.current;
        swipe.current = null;
        if (!from || Math.abs(e.clientY - from.y) > 60 || Math.abs(e.clientX - from.x) < 50 || document.getSelection()?.toString()) return;
        turnTo(turned + (e.clientX < from.x ? 1 : -1));
      }}
    >
      <div className="phone">
      <div className="book-frame" ref={rootRef}>
        <div className="book-sizer" aria-hidden="true">
          <div className="face front"><div className="page-body book-text" ref={sizer} lang={lang} /></div>
        </div>
        <div className="book" data-edge={edge}>
          {near.map((j) => {
            const flipped = j < turned;
            return (
              <div key={j} className={flipped ? "leaf flipped" : "leaf"} style={{ zIndex: flipped ? j : leafCount - j }}>
                {face(single ? j : j * 2, "front", j === turned)}
                {!single && face(j * 2 + 1 < count ? j * 2 + 1 : null, "back", j === turned - 1)}
              </div>
            );
          })}
        </div>
      </div>
      </div>
      <div className="book-controls">
        <button className="button quiet" disabled={turned <= 0 && !hasPrevious} onClick={() => turnTo(turned - 1)}>{turned <= 0 && hasPrevious ? "Previous chapter" : "Previous page"}</button>
        <span className="page-count" role="status">{label}</span>
        <button className="button quiet" disabled={turned >= maxTurned && !hasNext} onClick={() => turnTo(turned + 1)}>{turned >= maxTurned && hasNext ? "Next chapter" : "Next page"}</button>
      </div>
    </div>
  );
}
