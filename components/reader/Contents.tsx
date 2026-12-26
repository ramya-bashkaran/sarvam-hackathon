"use client";
import type { Annotation } from "@/lib/types";
import { Panel } from "./Panel";

interface Props {
  chapters: string[];
  position: number;
  /** While the lock is on, chapters other than this one are closed. */
  locked?: boolean;
  annotations: Annotation[];
  lang?: string;
  onGo: (chapter: number, paragraph?: number) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

const KINDS = { bookmark: "Bookmark", highlight: "Highlight", note: "Note" };

export function Contents({ locked = false, chapters, position, annotations, lang, onGo, onRemove, onClose }: Props) {
  return (
    <Panel title="Contents" onClose={onClose}>
      {locked && <p className="muted small">Other chapters open when the lock ends.</p>}
      <ol className="contents" lang={lang}>
        {chapters.map((title, i) => (
          <li key={i}><button aria-current={i === position ? "true" : undefined} disabled={locked && i !== position} onClick={() => onGo(i)}>{title}</button></li>
        ))}
      </ol>
      <h2>Bookmarks and notes</h2>
      {annotations.length === 0 ? (
        <p className="muted">Select any text to highlight it or add a note.</p>
      ) : (
        <ul className="saved">
          {annotations.map((a) => (
            <li key={a.id}>
              <button disabled={locked && a.chapter_position !== position} onClick={() => onGo(a.chapter_position, a.paragraph)}>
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
