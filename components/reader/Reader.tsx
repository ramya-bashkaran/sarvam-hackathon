"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { BeeCapsule } from "@/components/bee/BeeCapsule";
import { BeeLamp } from "./BeeLamp";
import type { ParagraphStyle } from "@/lib/books/types";
import { pickedText, type PickedText } from "@/lib/reader";
import { createClient } from "@/lib/supabase/client";
import { THEMES, themeStyle, type ThemeKey } from "@/lib/themes";
import type { Annotation, LibraryItem } from "@/lib/types";
import { BeeChat, type BeeAsk } from "@/components/bee/BeeChat";
import { Listen } from "@/components/podcast/Listen";
import { QuizInvite } from "@/components/quiz/QuizInvite";
import { QuizScreen, type QuizOutcome } from "@/components/quiz/QuizScreen";
import { Hearts } from "@/components/play/Hearts";
import { LockNote } from "@/components/play/LockNote";
import { Talk } from "@/components/talk/Talk";
import { useAnalysis } from "@/components/bee/useAnalysis";
import { MAX_QUOTE } from "@/lib/bee/types";
import type { PlayState } from "@/lib/play/types";
import { Book, type BookHandle } from "./Book";
import { Contents } from "./Contents";
import { ReaderSettings } from "./ReaderSettings";
import { useProgress } from "./useProgress";
import { useSettings } from "./useSettings";

interface Props {
  item: LibraryItem;
  position: number;
  chapters: string[];
  paragraphs: string[];
  styles: Record<string, ParagraphStyle>;
  initialAnnotations: Annotation[];
  startAt: number;
  /** Opened from a link to one passage, so the reader's own place stays where it was. */
  visiting: boolean;
  readerId: string;
  language: "en" | "ta";
  quiz: QuizInfo;
  play: PlayState;
}

/** What the reader has done with this chapter's quiz, and how many skips the book has left. */
interface QuizInfo {
  skipsLeft: number;
  status: "new" | "taken" | "skipped";
}

type Panel = "contents" | "settings" | "bee" | "talk" | "listen" | null;

export function Reader({ item, position, chapters, paragraphs, styles, initialAnnotations, startAt, visiting, readerId, language, quiz, play }: Props) {
  const router = useRouter();
  const book = item.books;
  const text = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<BookHandle>(null);
  const [annotations, setAnnotations] = useState(initialAnnotations);
  const [override, setOverride] = useState<ThemeKey | null>(item.theme_override);
  const [panel, setPanel] = useState<Panel>(null);
  const [picked, setPicked] = useState<PickedText[]>([]);
  const [writing, setWriting] = useState<{ picked: PickedText[]; note: string } | null>(null);
  const [message, setMessage] = useState("");
  const [ask, setAsk] = useState<BeeAsk | null>(null);
  const [lamp, setLamp] = useState(true);
  const [quizInfo, setQuizInfo] = useState(quiz);
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizMessage, setQuizMessage] = useState("");
  /** Set when a quiz couldn't be made, so a reader with no skips left isn't stuck on this chapter. */
  const [quizUnavailable, setQuizUnavailable] = useState(false);
  const analysis = useAnalysis(book, readerId);
  const { settings, change, mode, changeMode } = useSettings();
  const { place, save, move } = useProgress(item, position, paragraphs.length, startAt, !visiting);
  const theme = override ?? analysis.genre;
  const lang = book.language === "other" ? undefined : book.language;
  const last = position === chapters.length - 1;
  // With every skip used, the next chapter waits for an attempt at this one's quiz.
  const mustQuiz = !last && quizInfo.skipsLeft <= 0 && quizInfo.status === "new" && !quizUnavailable && !play.locked;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onSelect = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setPicked(text.current ? pickedText(text.current, document.getSelection()) : []), 150);
    };
    document.addEventListener("selectionchange", onSelect);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", onSelect);
    };
  }, []);

  async function annotate(kind: Annotation["kind"], where: PickedText[], note = "") {
    const rows = where.map((p, i) => ({
      book_id: item.book_id, kind, chapter_position: position, paragraph: p.paragraph,
      start_offset: p.start, end_offset: p.end, quote: p.quote.slice(0, 5000), note: i === 0 ? note : "",
    }));
    const { data, error } = await createClient().from("annotations").insert(rows).select();
    if (error) {
      setMessage("We couldn't save that. Check your connection and try again.");
      return false;
    }
    setAnnotations((all) => [...all, ...(data as Annotation[])]);
    document.getSelection()?.removeAllRanges();
    setPicked([]);
    setMessage({ bookmark: "Bookmark added.", highlight: "Highlighted.", note: "Note saved." }[kind]);
    return true;
  }

  async function removeAnnotation(id: string) {
    const { error } = await createClient().from("annotations").delete().eq("id", id);
    if (error) return setMessage("We couldn't remove that. Try again.");
    setAnnotations((all) => all.filter((a) => a.id !== id));
  }

  /** Opens BookieBee, with the selected text if there is any. */
  function openBee(action?: BeeAsk["action"]) {
    const quote = picked.map((p) => p.quote).join("\n").slice(0, MAX_QUOTE);
    setAsk(quote ? { action, quote, paragraph: picked[0].paragraph } : null);
    document.getSelection()?.removeAllRanges();
    setPicked([]);
    setPanel("bee");
  }

  const bookmark = () => {
    const p = place.current;
    return annotate("bookmark", [{ paragraph: p, start: 0, end: 0, quote: paragraphs[p]?.slice(0, 120) ?? "" }]);
  };

  async function changeTheme(next: ThemeKey | null) {
    const before = override;
    setOverride(next);
    const { error } = await createClient().from("library_entries").update({ theme_override: next }).eq("book_id", item.book_id).eq("user_id", item.user_id);
    if (error) {
      setOverride(before);
      setMessage("We couldn't change the look. Try again.");
    }
  }

  async function finish() {
    const { error } = await createClient().from("library_entries").update({ shelf: "finished", percent: 100 }).eq("book_id", item.book_id).eq("user_id", item.user_id);
    if (error) return setMessage("We couldn't mark this as finished. Try again.");
    router.push("/library");
    router.refresh();
  }

  async function skipQuiz() {
    setQuizBusy(true);
    setQuizMessage("");
    try {
      const response = await fetch("/api/quiz/skip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId: item.book_id, chapter: position }) });
      if (!response.ok) return setQuizMessage(((await response.json().catch(() => null))?.message as string | undefined) ?? "We couldn't skip that. Try again.");
      const { skipsLeft } = (await response.json()) as { skipsLeft: number };
      setQuizInfo({ skipsLeft, status: "skipped" });
      setMessage(`Quiz skipped. You can skip ${skipsLeft} more in this book.`);
    } catch {
      setQuizMessage("We couldn't reach Readora. Check your connection and try again.");
    } finally {
      setQuizBusy(false);
    }
  }

  function closeQuiz({ attempted, unavailable }: QuizOutcome) {
    setQuizOpen(false);
    if (unavailable) setQuizUnavailable(true);
    if (attempted) {
      setQuizInfo((info) => ({ ...info, status: "taken" }));
      // The page shows lives, so it reads them again.
      router.refresh();
    }
  }

  async function goTo(chapter: number, paragraph = 0) {
    if (chapter === position) {
      pagesRef.current?.show(paragraph);
      setPanel(null);
      return;
    }
    if (play.locked) return setMessage("You're out of lives, so other chapters are closed until the timer ends.");
    // Every way of going forward (bottom bar, arrow keys, swipe, Contents) waits for the quiz when no skips are left.
    if (chapter > position && mustQuiz) {
      setQuizMessage("");
      return setQuizOpen(true);
    }
    await save();
    router.push(`/read/${item.book_id}?chapter=${chapter}`);
  }

  const here = annotations.filter((a) => a.chapter_position === position);
  const style = {
    ...themeStyle(theme),
    "--reader-size": `${settings.size}px`, "--reader-spacing": settings.spacing, "--reader-width": `${settings.width}rem`,
  } as React.CSSProperties;
  // A quiz gets the whole screen: no BookieBee, selection toolbar, podcast or talk buttons.
  if (quizOpen) {
    return (
      <div className="reader" data-theme={theme} data-lamp="off" style={style}>
        <QuizScreen bookId={item.book_id} chapter={position} chapterTitle={chapters[position]} language={language} onClose={closeQuiz} />
      </div>
    );
  }

  return (
    <div className="reader" data-theme={theme} data-lamp={lamp ? "on" : "off"} style={style}>
      <BeeLamp isOn={lamp} onToggle={() => setLamp((prev) => !prev)} />
      <header className="reader-bar">
        <Link href="/library" className="bar-button" onClick={() => void save()}>Library</Link>
        <span className="bar-title" lang={lang}>{book.title}</span>
        <Hearts lives={play.lives} />
        <button className="bar-button" aria-expanded={panel === "contents"} onClick={() => setPanel(panel === "contents" ? null : "contents")}>Contents</button>
        <button
          type="button"
          className={`bar-button lamp-toggle ${lamp ? "is-lit" : "is-dim"}`}
          onClick={() => setLamp((prev) => !prev)}
          title={lamp ? "Night Lamp: Dim room & focus light" : "Turn Lamp on"}
          aria-label={lamp ? "Night Lamp: Dim room & focus light" : "Turn Lamp on"}
          aria-pressed={lamp}
        >
          <span className="lamp-icon" aria-hidden="true">{lamp ? "💡" : "🌙"}</span>
          <span className="lamp-text">{lamp ? "Lamp" : "Turn on"}</span>
        </button>
        <button className="bar-button" onClick={() => void bookmark()}>Bookmark</button>
        <button className="bar-button" aria-expanded={panel === "settings"} onClick={() => setPanel(panel === "settings" ? null : "settings")}>Display</button>
      </header>

      {panel === "contents" && (
        <Contents locked={play.locked} chapters={chapters} position={position} annotations={annotations} lang={lang} onGo={(c, p) => void goTo(c, p)} onRemove={(id) => void removeAnnotation(id)} onClose={() => setPanel(null)} />
      )}
      {panel === "settings" && (
        <ReaderSettings settings={settings} change={change} mode={mode} changeMode={changeMode} genre={analysis.genre} override={override} changeTheme={(t) => void changeTheme(t)} onClose={() => setPanel(null)} />
      )}

      {panel === "bee" && (
        <BeeChat
          bookId={item.book_id} chapter={position} place={place} language={language} isStudy={analysis.genre === "study"} outfit={theme}
          ask={ask} onAsked={() => setAsk(null)} onGo={(c, p) => void goTo(c, p)} onTalk={() => setPanel("talk")} onClose={() => setPanel(null)}
        />
      )}

      {panel === "listen" && (
        <Listen bookId={item.book_id} chapter={position} chapterTitle={chapters[position]} language={language} outfit={theme} onClose={() => setPanel(null)} />
      )}

      {panel === "talk" && (
        <Talk
          bookId={item.book_id} chapter={position} chapterTitle={chapters[position]} language={language} isStudy={analysis.genre === "study"} outfit={theme}
          onClose={(waiting) => {
            setPanel(null);
            if (waiting) setMessage("Conversation saved. You can make a card from it in Library, under Cards.");
          }}
        />
      )}

      {play.locked && <LockNote secondsLeft={play.secondsLeft} where="reader" />}

      <main>
        {analysis.state !== "idle" && (
          <p className="notice analysis" role="status">
            {analysis.state === "working" ? "BookieBee is looking at your book to set the scene…" : (
              <>This looks like {THEMES[analysis.genre].name.toLowerCase()}, so BookieBee dressed for it. <button className="link" onClick={() => setPanel("settings")}>Change the look</button></>
            )}
          </p>
        )}
        {visiting && (
          <p className="notice analysis">You&apos;re looking at one passage. <Link href={`/read/${item.book_id}`}>Go back to your place</Link></p>
        )}
        <Book
          paragraphs={paragraphs} styles={styles} marks={here} lang={lang} startAt={startAt} linked={visiting ? startAt : null}
          layoutKey={`${settings.size}/${settings.spacing}`} rootRef={text} handle={pagesRef} onPlace={move}
          hasPrevious={position > 0} hasNext={!last} onEdge={(direction) => void goTo(position + direction)}
          chapterLabel={`Chapter ${position + 1} of ${chapters.length}`} phone={settings.view === "phone"}
          title={(
            <>
              <Bee outfit={theme} size={104} label />
              <p>Chapter {position + 1} of {chapters.length}</p>
              <h1 className="book-title" lang={lang}>{chapters[position]}</h1>
              <button className="button quiet listen" aria-expanded={panel === "listen"} onClick={() => setPanel("listen")}>Listen first</button>
            </>
          )}
          end={(
            <>
              <section className="talk-invite" aria-labelledby="talk-invite">
                <Bee outfit={theme} size={72} />
                <div>
                  <h2 id="talk-invite">Finished this chapter?</h2>
                  <p>Talk it through with BookieBee, out loud or by typing.</p>
                </div>
                <button className="button" onClick={() => setPanel("talk")}>Talk it through</button>
              </section>
              <QuizInvite
                outfit={theme} skipsLeft={quizInfo.skipsLeft} status={quizInfo.status} locked={play.locked} busy={quizBusy} message={quizMessage}
                onTake={() => { setQuizMessage(""); setQuizOpen(true); }} onSkip={() => void skipQuiz()}
              />
              <nav className="chapter-nav" aria-label="Chapters">
                {position > 0 && <button className="button quiet" disabled={play.locked} onClick={() => void goTo(position - 1)}>Previous chapter</button>}
                {last && book.owner_id === readerId && (book.format === "photo" || book.format === "pdf") && <Link className="button quiet" href={`/library/pages?book=${item.book_id}`}>Add more pages</Link>}
                {last
                  ? <button className="button" onClick={() => void finish()}>I finished this book</button>
                  : mustQuiz
                    ? <button className="button" onClick={() => setQuizOpen(true)}>Take the quiz to go on</button>
                    : <button className="button" disabled={play.locked} onClick={() => void goTo(position + 1)}>Next chapter</button>}
              </nav>
            </>
          )}
        />
      </main>

      {picked.length > 0 && !writing && (
        <div className="pick-bar" role="toolbar" aria-label="Selected text">
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => void annotate("highlight", picked)}>Highlight</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => setWriting({ picked, note: "" })}>Add note</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => openBee("explain")}>Explain</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => openBee("simplify")}>Make simpler</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => openBee("translate")}>Translate</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => openBee()}>Ask</button>
        </div>
      )}
      {writing && (
        <form className="pick-bar note" onSubmit={async (event) => { event.preventDefault(); if (await annotate("note", writing.picked, writing.note.trim())) setWriting(null); }}>
          <label>
            Your note
            <textarea autoFocus required maxLength={5000} rows={3} value={writing.note} onChange={(e) => setWriting({ ...writing, note: e.target.value })} />
          </label>
          <div className="row">
            <button className="button" disabled={!writing.note.trim()}>Save note</button>
            <button type="button" className="button quiet" onClick={() => setWriting(null)}>Cancel</button>
          </div>
        </form>
      )}
      {picked.length === 0 && !writing && panel === null && (
        <BeeCapsule outfit={theme} onOpen={() => openBee()} />
      )}
      <p className="toast" role="status" key={message} hidden={!message} onAnimationEnd={() => setMessage("")}>{message}</p>
    </div>
  );
}
