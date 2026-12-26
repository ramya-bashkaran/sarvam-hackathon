"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ACCEPTED_FILES, BookError, parseBook, type ParsedBook } from "@/lib/books";
import { pageList } from "@/lib/books/pages";
import { createClient } from "@/lib/supabase/client";
import { Preview } from "./Preview";

type Step =
  | { name: "choose"; error?: string }
  | { name: "reading"; file: string }
  | { name: "check"; book: ParsedBook; error?: string }
  | { name: "saving"; book: ParsedBook };

const SAVE_ERRORS: Record<string, string> = {
  book_limit_reached: "Your library is full at 40 books. Remove one to add another.",
  book_too_long: "This book is too long for Readora right now. Try one volume at a time.",
};

export function AddBook() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ name: "choose" });
  const [dragging, setDragging] = useState(false);

  async function open(file: File | undefined) {
    if (!file) return;
    setStep({ name: "reading", file: file.name });
    try {
      setStep({ name: "check", book: await parseBook(file) });
    } catch (error) {
      setStep({ name: "choose", error: error instanceof BookError ? error.message : "Something went wrong while reading this file. Try again." });
    }
  }

  async function save(book: ParsedBook) {
    setStep({ name: "saving", book });
    const { title, author, language, format, wordCount, chapters } = book;
    const { data, error } = await createClient().rpc("create_book", { book: { title, author, language, format, wordCount }, chapters });
    if (error) {
      setStep({ name: "check", book, error: SAVE_ERRORS[error.message] ?? "We couldn't save this book. Check your connection and try again." });
      return;
    }
    router.push(`/read/${data}`);
  }

  if (step.name === "check" || step.name === "saving") {
    const { book } = step;
    const edit = (part: Partial<ParsedBook>) => setStep({ name: "check", book: { ...book, ...part } });
    const busy = step.name === "saving";
    return (
      <form className="card stack" onSubmit={(event) => { event.preventDefault(); void save({ ...book, title: book.title.trim(), author: book.author.trim() }); }}>
        <h2>Does this look right?</h2>
        <label>Title<input required maxLength={300} pattern=".*\S.*" value={book.title} disabled={busy} onChange={(e) => edit({ title: e.target.value })} /></label>
        <label>Author<input maxLength={300} value={book.author} disabled={busy} onChange={(e) => edit({ author: e.target.value })} /></label>
        <p className="muted">
          {book.chapters.length} {book.chapters.length === 1 ? "chapter" : "chapters"}, about {book.wordCount.toLocaleString("en-IN")} words.
        </p>
        <Preview book={book} />
        {book.untidyPages && (
          <p className="notice">{pageList(book.untidyPages)} may look untidy, because of formulas, tables or an unusual layout. An EPUB of the same book usually reads better.</p>
        )}
        {step.name === "check" && step.error && <p className="error" role="alert">{step.error}</p>}
        <div className="row">
          <button className="button" disabled={busy}>{busy ? "Adding…" : "Add to library"}</button>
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
      <button className="button" disabled={reading} onClick={() => input.current?.click()}>Choose a file</button>
      {step.name === "choose" && step.error && <p className="error" role="alert">{step.error}</p>}
    </section>
  );
}
