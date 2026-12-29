"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { DriveNotice } from "@/lib/account";
import { ACCEPTED_FILES, BookError, parseBook, withPages, type ParsedBook, type PdfPages } from "@/lib/books";
import { pageList } from "@/lib/books/pages";
import { createClient } from "@/lib/supabase/client";
import { DriveModal } from "./DriveModal";
import { PageRange, PAGES_NOTICE, PagesProgress } from "./PagesParts";
import { Preview } from "./Preview";
import { useReadPages } from "./useReadPages";
import { type Language, asLanguage } from "@/lib/languages";

type Step =
  | { name: "choose"; error?: string }
  | { name: "reading"; file: string }
  /** Pictures of pages, with no text of its own. */
  | { name: "scanned"; file: File; pdf: PdfPages; error?: string }
  | { name: "check"; book: ParsedBook; file: File; choosing?: boolean; error?: string }
  | { name: "saving"; book: ParsedBook; file: File };

const SAVE_ERRORS: Record<string, string> = {
  book_limit_reached: "Your library is full at 40 books. Remove one to add another.",
  book_too_long: "This book is too long for Readora right now. Try one volume at a time.",
};

/** `drive` is set when Google has just sent the reader back, so the Drive window opens again. */
export function AddBook({ drive }: { drive?: DriveNotice }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ name: "choose" });
  const [dragging, setDragging] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [driveNotice, setDriveNotice] = useState(drive);
  const [driveOpen, setDriveOpen] = useState(Boolean(drive));
  const menu = useRef<HTMLDivElement>(null);
  const { left, refresh, progress, read, cancel } = useReadPages();

  useEffect(() => {
    // So that reloading the page doesn't open the window again.
    if (drive) window.history.replaceState(null, "", "/library");
  }, [drive]);

  useEffect(() => {
    if (!menuOpen) return;
    const away = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) setMenuOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", escape); };
  }, [menuOpen]);

  async function open(file: File | undefined) {
    if (!file) return;
    setStep({ name: "reading", file: file.name });
    try {
      const book = await parseBook(file);
      if (book.pdf) void refresh();
      setStep({ name: "check", book, file });
    } catch (error) {
      if (error instanceof BookError && error.pdf) {
        void refresh();
        return setStep({ name: "scanned", file, pdf: error.pdf });
      }
      setStep({ name: "choose", error: error instanceof BookError ? error.message : "Something went wrong while reading this file. Try again." });
    }
  }

  /** Has Sarvam read some pages, then builds the book again with them in place. */
  async function readAgain(from: Extract<Step, { name: "scanned" | "check" }>, numbers: number[], language: Language) {
    const pdf = from.name === "scanned" ? from.pdf : from.book.pdf;
    if (!pdf) return;
    const before = from.name === "check" ? { ...from, choosing: false, error: undefined } : { ...from, error: undefined };
    setStep(before);
    try {
      const { drawPages } = await import("@/lib/books/pictures");
      const result = await read(drawPages(from.file, numbers), numbers.length, language);
      if (!result) return;
      const found = new Map(result.pages.flatMap((blocks, i) => (blocks ? [[numbers[i], blocks] as const] : [])));
      const missing = numbers.filter((n) => !found.has(n));
      const error = result.problem || (missing.length ? `Sarvam found no text on ${pageList(missing).replace(/^P/, "p")}.` : undefined);
      if (!found.size) return setStep({ ...before, error });
      const book = await withPages(pdf, found, from.file.name, from.name === "check" ? from.book.untidyPages : []);
      // Keep what the reader already typed.
      setStep({ name: "check", file: from.file, error, book: from.name === "check" ? { ...book, title: from.book.title, author: from.book.author } : book });
    } catch (error) {
      setStep({ ...before, error: error instanceof BookError ? error.message : "Something went wrong while reading those pages. Try again." });
    }
  }

  async function save(book: ParsedBook, file: File) {
    setStep({ name: "saving", book, file });
    const { title, author, language, format, wordCount, chapters } = book;
    const { data, error } = await createClient().rpc("create_book", { book: { title, author, language, format, wordCount }, chapters });
    if (error) {
      setStep({ name: "check", book, file, error: SAVE_ERRORS[error.message] ?? "We couldn't save this book. Check your connection and try again." });
      return;
    }
    router.push(`/read/${data}`);
  }

  if (step.name === "scanned") {
    return (
      <section className="card stack">
        <h2>Which pages should we read?</h2>
        <p>{new BookError("scanned").message} Sarvam AI can read them for you. You can add more pages later.</p>
        {step.error && <p className="error" role="alert">{step.error}</p>}
        {progress ? <PagesProgress {...progress} onCancel={cancel} /> : left === null ? <p className="muted" role="status">Checking how many pages you can have read today…</p> : (
          <PageRange key={left} count={step.pdf.pages.length} left={left} language="en" onRead={(numbers, language) => void readAgain(step, numbers, language)} />
        )}
        {!progress && <div className="row"><button className="link" onClick={() => setStep({ name: "choose" })}>Cancel</button></div>}
      </section>
    );
  }

  if (step.name === "check" || step.name === "saving") {
    const { book, file } = step;
    const edit = (part: Partial<ParsedBook>) => setStep({ name: "check", file, book: { ...book, ...part } });
    const busy = step.name === "saving" || progress !== null;
    const untidy = book.untidyPages ?? [];
    const now = untidy.slice(0, left ?? 0);
    const usual = asLanguage(book.language);
    return (
      <form className="card stack" onSubmit={(event) => { event.preventDefault(); void save({ ...book, title: book.title.trim(), author: book.author.trim() }, file); }}>
        <h2>Does this look right?</h2>
        <label>Title<input required maxLength={300} pattern=".*\S.*" value={book.title} disabled={busy} onChange={(e) => edit({ title: e.target.value })} /></label>
        <label>Author<input maxLength={300} value={book.author} disabled={busy} onChange={(e) => edit({ author: e.target.value })} /></label>
        <p className="muted">
          {book.chapters.length} {book.chapters.length === 1 ? "chapter" : "chapters"}, about {book.wordCount.toLocaleString("en-IN")} words.
        </p>
        <Preview book={book} />
        {progress ? <PagesProgress {...progress} onCancel={cancel} /> : step.name === "check" && step.choosing && book.pdf && left !== null ? (
          <PageRange count={book.pdf.pages.length} left={left} language={usual} onRead={(numbers, language) => void readAgain(step, numbers, language)} />
        ) : untidy.length > 0 ? (
          <div className="notice stack tight">
            <p>
              <strong>{pageList(untidy)} may look untidy.</strong> {now.length > 0 ? `Sarvam AI can read ${untidy.length === 1 ? "a picture of it" : "pictures of them"} instead.` : "They may have formulas, tables or an unusual layout."}
              {now.length > 0 && now.length < untidy.length && ` It can read ${now.length} of them today.`}
            </p>
            {now.length > 0 && step.name === "check" && (
              <>
                <p className="small">{PAGES_NOTICE}</p>
                <div className="row">
                  <button type="button" className="button quiet" onClick={() => void readAgain(step, now, usual)}>Let Sarvam read {now.length === 1 ? "it" : "them"}</button>
                  <button type="button" className="link" onClick={() => edit({ untidyPages: undefined })}>Leave as is</button>
                </div>
              </>
            )}
          </div>
        ) : step.name === "check" && book.pdf && left !== null && left > 0 && (
          <p className="small">Does the text look wrong? <button type="button" className="link" onClick={() => setStep({ ...step, choosing: true })}>Let Sarvam read the pages</button></p>
        )}
        {step.name === "check" && step.error && <p className="error" role="alert">{step.error}</p>}
        <div className="row">
          <button className="button" disabled={busy}>{step.name === "saving" ? "Adding…" : "Add to library"}</button>
          <button type="button" className="button quiet" disabled={busy} onClick={() => setStep({ name: "choose" })}>Cancel</button>
        </div>
      </form>
    );
  }

  const reading = step.name === "reading";
  return (
    <section
      className="drop" data-dragging={dragging}
      onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => { event.preventDefault(); setDragging(false); if (!reading) void open(event.dataTransfer.files[0]); }}
    >
      <input ref={input} type="file" accept={ACCEPTED_FILES} hidden aria-label="Choose a book file" onChange={(event) => { void open(event.target.files?.[0]); event.target.value = ""; }} />
      <div>
        <h2>{reading ? "Opening your book…" : "Add a book"}</h2>
        <p className="muted" role="status">{reading ? step.file : "PDF, EPUB, TXT or DOCX, up to 30 MB. Only you can see books you add."}</p>
      </div>
      {driveOpen && <DriveModal notice={driveNotice} onClose={() => { setDriveOpen(false); setDriveNotice(undefined); }} onPick={(file) => void open(file)} />}
      <div className="row">
        <div className="menu-wrap" ref={menu}>
          <button className="button" disabled={reading} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}> Upload ▾</button>
          {menuOpen && (
            <div className="upload-menu" role="menu" onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitem]")];
              const next = items.indexOf(document.activeElement as HTMLButtonElement) + (event.key === "ArrowDown" ? 1 : -1);
              items[(next + items.length) % items.length]?.focus();
            }}>
              <button role="menuitem" autoFocus onClick={() => { setMenuOpen(false); input.current?.click(); }}>From local</button>
              <button role="menuitem" onClick={() => { setMenuOpen(false); setDriveOpen(true); }}>From Drive</button>
            </div>
          )}
        </div>
        {!reading && <Link className="button quiet" href="/library/pages">Snap a page</Link>}
      </div>
      {step.name === "choose" && step.error && <p className="error" role="alert">{step.error}</p>}
    </section>
  );
}
