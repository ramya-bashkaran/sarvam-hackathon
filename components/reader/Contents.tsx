"use client";
import { BookSearch } from "@/components/search/BookSearch";
import type { Annotation } from "@/lib/types";
import { Panel } from "./Panel";

interface Props {
  bookId: string;
  chapters: string[];
  position: number;
  annotations: Annotation[];
  lang?: string;
  onGo: (chapter: number, paragraph?: number, offset?: number) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

const KINDS = { bookmark: "Bookmark", highlight: "Highlight", note: "Note" };

export function Contents({ bookId, chapters, position, annotations, lang, onGo, onRemove, onClose }: Props) {
  return (
    <Panel title="Contents" onClose={onClose}>
      <BookSearch bookId={bookId} chapters={chapters} position={position} onGo={(p) => onGo(position, p)} />
      <ol className="contents" lang={lang}>
        {chapters.map((title, i) => (
          <li key={i}><button aria-current={i === position ? "true" : undefined} onClick={() => onGo(i)}>{title}</button></li>
        ))}
      </ol>
      <h2>Bookmarks and notes</h2>
      {annotations.length === 0 ? (
        <p className="muted">Select any text to highlight it or add a note.</p>
      ) : (
        <ul className="saved">
          {annotations.map((a) => (
            <li key={a.id}>
              <button onClick={() => onGo(a.chapter_position, a.paragraph, a.start_offset)}>
                <span className="muted small">{KINDS[a.kind]}, chapter {a.chapter_position + 1}</span>
                {a.note && <strong>{a.note}</strong>}
                <q lang={lang}>{a.quote.length > 120 ? `${a.quote.slice(0, 120)}…` : a.quote}</q>
              </button>
              <button className="link" aria-label={`Remove ${KINDS[a.kind].toLowerCase()}`} onClick={() => onRemove(a.id)}>Remove</button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
