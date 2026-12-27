import type { ParagraphStyle } from "@/lib/books/types";
import { passageLang, segments } from "@/lib/reader";
import type { Annotation } from "@/lib/types";

interface Props {
  index: number;
  text: string;
  kind?: ParagraphStyle;
  /** Highlights, notes and bookmarks in this chapter. */
  marks: Annotation[];
  lang?: string;
  /** The reader followed a link to this paragraph. */
  linked: boolean;
  /** Being read aloud now. */
  spoken?: boolean;
  /** The piece of the paragraph to show, when a page holds only part of it. */
  start?: number;
  end?: number;
}

/** One paragraph of the book, or the piece of it that fits on a page. */
export function Passage({ index, text, kind, marks, lang, linked, spoken, start = 0, end = text.length }: Props) {
  const here = marks.filter((a) => a.paragraph === index);
  const heading = kind === "heading";
  return (
    <p
      data-p={index} data-from={start || undefined} data-style={kind} lang={passageLang(lang, text)}
      role={heading ? "heading" : undefined} aria-level={heading ? 2 : undefined}
      data-linked={(linked && start === 0) || undefined}
      data-spoken={spoken || undefined}
      data-bookmarked={(start === 0 && here.some((a) => a.kind === "bookmark")) || undefined}
    >
      {segments(text.slice(start, end), here, start).map((part, n) =>
        part.annotation ? <mark key={n} data-kind={part.annotation.kind} title={part.annotation.note || undefined}>{part.text}</mark> : <span key={n}>{part.text}</span>,
      )}
    </p>
  );
}
