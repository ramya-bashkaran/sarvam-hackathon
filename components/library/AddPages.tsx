"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookError, chapterFromPages, parseBook, withPages, type ParsedBook, type PdfPages } from "@/lib/books";
import { pageList } from "@/lib/books/pages";
import { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types";
import { LanguageChoice, PageRange, PagesProgress, PHOTOS_NOTICE } from "./PagesParts";
import { Preview } from "./Preview";
import { useReadPages } from "./useReadPages";
import type { Language } from "@/lib/languages";

const MOST = 10;
/** iPhones turn their own photo format into JPEG when it isn't listed here. */
const PHOTOS = "image/jpeg,image/png,image/webp";

interface Snap {
  id: number;
  file: File;
  url: string;
}

type Step =
  | { name: "photos" }
  | { name: "opening" }
  | { name: "pdf"; file: File; pdf: PdfPages }
  | { name: "check"; found: ParsedBook; chapter: string; saving?: boolean };

interface Props {
  book: Pick<Book, "id" | "title" | "language" | "chapter_count"> | null;
  language: Language;
}

/** Turns photographs of a printed book into a chapter, or adds scanned pages to a book. */
export function AddPages({ book, language: usual }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const pdfInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ name: "photos" });
  const [snaps, setSnaps] = useState<Snap[]>([]);
  const [language, setLanguage] = useState(usual);
  const [about, setAbout] = useState({ title: book?.title ?? "", author: "" });
  const [error, setError] = useState("");
  const { left, refresh, progress, read, cancel } = useReadPages();
  const nextId = useRef(0);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    void refresh();
    const made = urls.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, [refresh]);

  const most = Math.min(MOST, left ?? MOST);

  function add(files: FileList | null) {
    const photos = [...(files ?? [])];
    if (!photos.length) return;
    const room = most - snaps.length;
    setError(photos.length > room ? `You can add ${most} pages at a time, so we took the first ${Math.max(0, room)}.` : "");
    setSnaps([...snaps, ...photos.slice(0, Math.max(0, room)).map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { id: nextId.current++, file, url };
    })]);
  }

  const remove = (id: number) => setSnaps(snaps.filter((s) => s.id !== id));
  const earlier = (i: number) => setSnaps(snaps.map((s, n) => (n === i - 1 ? snaps[i] : n === i ? snaps[i - 1] : s)));

  async function openPdf(file: File | undefined) {
    if (!file) return;
    setError("");
    setStep({ name: "opening" });
    let pdf: PdfPages | undefined;
    let problem = "Choose a PDF, or add photos instead.";
    try {
      pdf = (await parseBook(file)).pdf;
    } catch (caught) {
      if (caught instanceof BookError) [pdf, problem] = [caught.pdf, caught.message];
    }
    if (pdf) return setStep({ name: "pdf", file, pdf });
    setError(problem);
    setStep({ name: "photos" });
  }

  async function* shrunk(files: File[]) {
    const { shrinkPhoto } = await import("@/lib/books/pictures");
    for (const file of files) yield await shrinkPhoto(file);
  }

  const nextChapter = `Chapter ${(book?.chapter_count ?? 0) + 1}`;

  async function readPhotos() {
    setError("");
    try {
      const result = await read(shrunk(snaps.map((s) => s.file)), snaps.length, language);
      if (!result) return;
      const missing = result.pages.flatMap((p, i) => (p ? [] : [i + 1]));
      const good = result.pages.filter((p) => p !== null);
      if (missing.length) setError(result.problem || `Sarvam found no text on ${pageList(missing).replace(/^P/, "p")}. A sharper photo in good light may help.`);
      if (good.length) show(await chapterFromPages(good, nextChapter));
    } catch (caught) {
      setError(caught instanceof BookError ? "Sarvam found no text on those pages. Sharper photos in good light may help." : "Something went wrong while reading those pages. Try again.");
    }
  }

  async function readPdf({ file, pdf }: { file: File; pdf: PdfPages }, numbers: number[], chosen: Language) {
    setError("");
    try {
      const { drawPages } = await import("@/lib/books/pictures");
      const result = await read(drawPages(file, numbers), numbers.length, chosen);
      if (!result) return;
      const good = new Map(result.pages.flatMap((blocks, i) => (blocks ? [[numbers[i], blocks] as const] : [])));
      const missing = numbers.filter((n) => !good.has(n));
      if (missing.length) setError(result.problem || `Sarvam found no text on ${pageList(missing).replace(/^P/, "p")}.`);
      if (!good.size) return;
      const found = await withPages({ ...pdf, pages: pdf.pages.map(() => []) }, good, file.name);
      // Pages from the middle of a chapter have no title of their own.
      const name = `Pages ${numbers[0]}–${numbers[numbers.length - 1]}`;
      show({ ...found, chapters: found.chapters.map((c, i) => (/^(Full text|Opening|Part \d+)$/.test(c.title) ? { ...c, title: i ? `${name}, part ${i + 1}` : name } : c)) });
    } catch (caught) {
      setError(caught instanceof BookError ? caught.message : "Something went wrong while reading those pages. Try again.");
    }
  }

  const show = (found: ParsedBook) => setStep({ name: "check", found, chapter: found.chapters[0].title });

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (step.name !== "check") return;
    setStep({ ...step, saving: true });
    setError("");
    const { found } = step;
    const chapters = found.chapters.map((c, i) => (i ? c : { ...c, title: step.chapter.trim() }));
    const supabase = createClient();
    const { data, error: failed } = book
      ? await supabase.rpc("add_chapters", { book: book.id, new_chapters: chapters })
      : await supabase.rpc("create_book", { book: { title: about.title.trim(), author: about.author.trim(), language: found.language, format: found.format, wordCount: found.wordCount }, chapters });
    if (failed) {
      setStep({ ...step, saving: false });
      return setError(failed.message === "book_limit_reached" ? "Your library is full at 40 books. Remove one to add another." : "We couldn't save these pages. Check your connection and try again.");
    }
    router.push(book ? `/read/${book.id}?chapter=${data}` : `/read/${data}`);
  }

  const problem = error && <p className="error" role="alert">{error}</p>;
  return (
    <>
      <h1>{book ? "Add pages" : "Snap a page"}</h1>
      {book && <p>These go at the end of <strong lang={book.language === "other" ? undefined : book.language}>{book.title}</strong>, as a new chapter.</p>}

      {step.name === "check" ? (
        <form className="card stack" onSubmit={(event) => void save(event)}>
          <h2>Does this look right?</h2>
          {problem}
          {!book && (
            <>
              <label>Book title<input required maxLength={300} pattern=".*\S.*" value={about.title} onChange={(e) => setAbout({ ...about, title: e.target.value })} /></label>
              <label>Author<input maxLength={300} value={about.author} onChange={(e) => setAbout({ ...about, author: e.target.value })} /></label>
            </>
          )}
          <label>{step.found.chapters.length > 1 ? "First chapter" : "Chapter name"}<input required maxLength={200} pattern=".*\S.*" value={step.chapter} onChange={(e) => setStep({ ...step, chapter: e.target.value })} /></label>
          <Preview book={step.found} />
          <div className="row">
            <button className="button" disabled={step.saving}>{step.saving ? "Adding…" : book ? "Add to this book" : "Add to library"}</button>
            <button type="button" className="button quiet" disabled={step.saving} onClick={() => { setError(""); setStep({ name: "photos" }); }}>Go back</button>
          </div>
        </form>
      ) : (
        <section className="card stack">
          {step.name === "pdf" ? (
            <>
              <h2>Which pages should we read?</h2>
              {problem}
              {progress ? <PagesProgress {...progress} onCancel={cancel} /> : (
                <PageRange key={left} count={step.pdf.pages.length} left={left ?? 0} language={language} onRead={(numbers, chosen) => void readPdf(step, numbers, chosen)} />
              )}
              {!progress && <div className="row"><button className="link" onClick={() => setStep({ name: "photos" })}>Go back</button></div>}
            </>
          ) : (
            <>
              <h2>Photograph a printed book</h2>
              <p>Take a clear photo of each page, in order. Together they become one chapter you can read and talk about.</p>
              {left === 0 ? <p className="notice">Sarvam has read all the pages it can today. Come back tomorrow for more.</p> : (
                <>
                  {snaps.length > 0 && (
                    <ol className="snaps">
                      {snaps.map((snap, i) => (
                        <li key={snap.id}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- a photo on this device, not on the web */}
                          <img src={snap.url} alt={`Page ${i + 1}`} />
                          <strong>Page {i + 1}</strong>
                          {!progress && (
                            <span className="row tight">
                              {i > 0 && <button className="link" aria-label={`Move page ${i + 1} earlier`} onClick={() => earlier(i)}>Earlier</button>}
                              <button className="link" aria-label={`Remove page ${i + 1}`} onClick={() => remove(snap.id)}>Remove</button>
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                  {problem}
                  {progress ? <PagesProgress {...progress} onCancel={cancel} /> : (
                    <>
                      {snaps.length > 0 && <LanguageChoice value={language} onChange={setLanguage} />}
                      <p className="muted small">{left !== null && `You can have ${left} ${left === 1 ? "page" : "pages"} read today. `}{PHOTOS_NOTICE}</p>
                      <div className="row">
                        {snaps.length > 0 && <button className="button" onClick={() => void readPhotos()}>Read {snaps.length} {snaps.length === 1 ? "page" : "pages"}</button>}
                        {snaps.length < most && (
                          <button className={snaps.length ? "button quiet" : "button"} disabled={step.name === "opening"} onClick={() => input.current?.click()}>{snaps.length ? "Add another" : "Add photos"}</button>
                        )}
                        {book && !snaps.length && <button className="button quiet" disabled={step.name === "opening"} onClick={() => pdfInput.current?.click()}>{step.name === "opening" ? "Opening…" : "Use a scanned PDF"}</button>}
                      </div>
                    </>
                  )}
                </>
              )}
            </>
          )}
          <input ref={input} type="file" accept={PHOTOS} multiple hidden aria-label="Choose photos of pages" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          <input ref={pdfInput} type="file" accept=".pdf" hidden aria-label="Choose a scanned PDF" onChange={(e) => { void openPdf(e.target.files?.[0]); e.target.value = ""; }} />
        </section>
      )}
      {!progress && <p><Link href={book ? `/read/${book.id}` : "/library"}>{book ? "Back to the book" : "Back to Library"}</Link></p>}
    </>
  );
}
