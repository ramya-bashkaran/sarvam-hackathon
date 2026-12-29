"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Bee } from "@/components/bee/Bee";
import { BeeJar } from "@/components/bee/BeeJar";
import { isExtra } from "@/lib/books/extras";
import type { ParagraphStyle } from "@/lib/books/types";
import { pickedText, type PickedText } from "@/lib/reader";
import { SayIt } from "@/components/voice/SayIt";
import { createClient } from "@/lib/supabase/client";
import { moodStyle } from "@/lib/mood";
import { THEMES, themeStyle, type ThemeKey } from "@/lib/themes";
import { nextStep, type TourStep } from "@/lib/tour";
import type { Annotation, LibraryItem } from "@/lib/types";
import { BeeChat, type BeeAsk } from "@/components/bee/BeeChat";
import { Listen } from "@/components/podcast/Listen";
import { Quiz } from "@/components/quiz/Quiz";
import { useReadyAtEnd } from "@/components/talk/ready";
import { Talk } from "@/components/talk/Talk";
import { useAnalysis } from "@/components/bee/useAnalysis";
import { MAX_QUOTE } from "@/lib/bee/types";
import { BeeLamp } from "./BeeLamp";
import { Book, type BookHandle } from "./Book";
import { Contents } from "./Contents";
import { Passage } from "./Passage";
import { ExplainBack } from "./ExplainBack";
import { ReadAloud, type Spot } from "./ReadAloud";
import { ReaderSettings } from "./ReaderSettings";
import { SideBySide } from "./SideBySide";
import { Tour } from "./Tour";
import { useMood } from "./useMood";
import { useKeepReading } from "./useKeepReading";
import { useProgress } from "./useProgress";
import { useSettings, type Settings } from "./useSettings";
import type { Language } from "@/lib/languages";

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
  /** Groups reading this book. `same` means their chapters match this copy's. */
  groups: { id: string; name: string; same: boolean }[];
  readerId: string;
  language: Language;
  /** The visitor chose "Try it in a minute". */
  tour: boolean;
}

type Panel = "contents" | "settings" | "bee" | "talk" | "listen" | "quiz" | "explain" | "side" | null;

export function Reader({ item, position, chapters, paragraphs, styles, initialAnnotations, startAt, visiting, groups, readerId, language, tour: touring }: Props) {
  const router = useRouter();
  const book = item.books;
  const text = useRef<HTMLDivElement>(null);
  const pages = useRef<BookHandle>(null);
  const [annotations, setAnnotations] = useState(initialAnnotations);
  const [override, setOverride] = useState<ThemeKey | null>(item.theme_override);
  const [panel, setPanel] = useState<Panel>(null);
  const [tour, setTour] = useState<TourStep | null>(touring ? "listen" : null);
  const [keptCard, setKeptCard] = useState("");
  const [picked, setPicked] = useState<PickedText[]>([]);
  const [writing, setWriting] = useState<{ picked: PickedText[]; note: string } | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [message, setMessage] = useState("");
  const [ask, setAsk] = useState<BeeAsk | null>(null);
  const [lamp, setLamp] = useState({ on: true, turns: 0 });
  const [openAt, setOpenAt] = useState(startAt);
  /** Where the voice was asked to start. Null when nothing is read aloud. */
  const [reading, setReading] = useState<Spot | null>(null);
  const [spoken, setSpoken] = useState<number | null>(null);
  /** The paragraphs on the open page. */
  const [showing, setShowing] = useState<number[]>([]);
  const spokenAt = useRef<Spot | null>(null);
  const analysis = useAnalysis(book, readerId);
  const { settings, change, mode, changeMode } = useSettings();
  const scrolling = settings.view === "scroll";
  const { place, at, save, move } = useProgress(item, position, paragraphs.length, startAt, text, scrolling, !visiting);
  useKeepReading();
  const theme = override ?? analysis.genre;
  const lang = book.language === "other" ? undefined : book.language;
  const last = position === chapters.length - 1;
  const extra = isExtra(chapters[position]);
  useReadyAtEnd(item.book_id, position, language, !visiting && !extra && at >= paragraphs.length - 1);
  const mood = useMood(item.book_id, position, at, settings.moods && !extra && lang !== undefined && analysis.state !== "working" && analysis.genre !== "study");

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

  // Makes the chapters read so far ready to search, once the reader has settled in. Nothing waits for it.
  useEffect(() => {
    const timer = setTimeout(() => {
      fetch("/api/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId: item.book_id }) }).catch(() => {});
    }, 10_000);
    return () => clearTimeout(timer);
  }, [item.book_id]);

  const showOpen = useCallback((next: number[]) => setShowing((now) => (now.join() === next.join() ? now : next)), []);

  // Pages say what is open. When scrolling, it's whatever is on the screen, checked once the reader pauses.
  useEffect(() => {
    if (!scrolling || panel !== "side") return;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => showOpen([...(text.current?.querySelectorAll<HTMLElement>("[data-p]") ?? [])].filter((p) => {
      const { top, bottom } = p.getBoundingClientRect();
      return bottom > 80 && top < window.innerHeight - 40;
    }).map((p) => Number(p.dataset.p)));
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(look, 250);
    };
    later();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
    };
  }, [scrolling, panel, showOpen]);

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

  function changeView(view: Settings["view"]) {
    void save(); // Finds the place in the old view, so the new one opens there.
    setOpenAt(place.current);
    change({ view });
  }

  async function finish() {
    await save(); // First, so a late save can't take the book back below 100%.
    const { error } = await createClient().from("library_entries").update({ shelf: "finished", percent: 100 }).eq("book_id", item.book_id).eq("user_id", item.user_id);
    if (error) return setMessage("We couldn't mark this as finished. Try again.");
    router.push("/home");
    router.refresh();
  }

  async function goTo(chapter: number, paragraph = 0, { keepPanel = false, offset = 0 } = {}) {
    if (chapter === position) {
      // On wide screens the text sits beside the panel. On phones it is hidden behind it.
      if (!keepPanel || !window.matchMedia("(min-width: 64rem)").matches) setPanel(null);
      if (scrolling) text.current?.querySelector(`[data-p="${paragraph}"]`)?.scrollIntoView({ block: "center" });
      else pages.current?.show(paragraph, offset);
      return;
    }
    await save();
    router.push(`/read/${item.book_id}?chapter=${chapter}`);
  }

  /** Whether the reader can see this place now. Long paragraphs run past the edge, so it looks at the line. */
  const canSee = useCallback(({ paragraph, offset }: Spot) => {
    if (!scrolling) return pages.current?.shows(paragraph, offset) ?? true;
    const box = text.current?.querySelector(`[data-p="${paragraph}"]`)?.getBoundingClientRect();
    if (!box) return true;
    const line = box.top + (box.height * offset) / Math.max(1, paragraphs[paragraph].length);
    return line > 60 && line < window.innerHeight - 140;
  }, [scrolling, paragraphs]);

  /** Keeps the page with the voice. A reader who has turned to another page is left there. */
  const follow = useCallback((spot: Spot, jumped: boolean) => {
    const before = spokenAt.current;
    spokenAt.current = spot;
    setSpoken(spot.paragraph);
    if (canSee(spot) || (!jumped && before && !canSee(before))) return;
    if (!scrolling) return pages.current?.show(spot.paragraph, spot.offset);
    const box = text.current?.querySelector(`[data-p="${spot.paragraph}"]`)?.getBoundingClientRect();
    if (box) window.scrollBy({ top: box.top + (box.height * spot.offset) / Math.max(1, paragraphs[spot.paragraph].length) - window.innerHeight * 0.3 });
  }, [canSee, scrolling, paragraphs]);

  function stopReading() {
    setReading(null);
    setSpoken(null);
    spokenAt.current = null;
  }

  function readToMe() {
    if (reading) return stopReading();
    setPanel(null);
    if (scrolling) void save(); // Finds the line at the top of the screen.
    setReading({ paragraph: place.current, offset: 0 });
  }

  /** While the book is read aloud, a tap on a paragraph moves the voice there. */
  function moveVoice(event: MouseEvent) {
    if (!reading || !document.getSelection()?.isCollapsed) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-p]");
    if (target) setReading({ paragraph: Number(target.dataset.p), offset: Number(target.dataset.from ?? 0) });
  }

  const here = annotations.filter((a) => a.chapter_position === position);
  const style = {
    ...themeStyle(theme), ...(mood && moodStyle(theme, mood)),
    "--reader-size": `${settings.size}px`, "--reader-spacing": settings.spacing, "--reader-width": `${settings.width}rem`,
  } as React.CSSProperties;

  const number = extra ? chapters[position] : `Chapter ${chapters.slice(0, position + 1).filter((c) => !isExtra(c)).length} of ${chapters.filter((c) => !isExtra(c)).length}`;
  const heading = (
    <>
      {!extra && <p>{number}</p>}
      <h1 className="book-title" lang={lang}>{chapters[position]}</h1>
      <div className="row center">
        {!extra && <button className="button quiet listen" aria-expanded={panel === "listen"} onClick={() => setPanel("listen")}>Listen first</button>}
        {lang && !reading && <button className="button quiet listen" onClick={readToMe}>Read to me</button>}
        {lang && <button className="button quiet listen" aria-expanded={panel === "side"} onClick={() => setPanel("side")}>Side by side</button>}
      </div>
    </>
  );
  const closing = (
    <>
      {!extra && <section className="talk-invite" aria-labelledby="talk-invite">
        <Bee outfit={theme} size={72} />
        <div>
          <h2 id="talk-invite">Finished this chapter?</h2>
          <p>Talk it through with BookieBee, out loud or by typing. Or explain it in your own words and see what stayed with you.</p>
        </div>
        <button className="button" onClick={() => setPanel("talk")}>Talk it through</button>
        <button className="button quiet" onClick={() => setPanel("explain")}>Explain it back</button>
        <button className="button quiet" onClick={() => setPanel("quiz")}>Take the quiz</button>
        {groups.map((g) => <Link key={g.id} className="button quiet" href={g.same ? `/community/${g.id}/${position}` : `/community/${g.id}`}>Discuss in {g.name}</Link>)}
      </section>}

      <nav className="chapter-nav" aria-label="Chapters">
        {position > 0 && <button className="button quiet" onClick={() => void goTo(position - 1)}>Previous chapter</button>}
        {last && book.owner_id === readerId && (book.format === "photo" || book.format === "pdf") && <Link className="button quiet" href={`/library/pages?book=${item.book_id}`}>Add more pages</Link>}
        {last ? <button className="button" onClick={() => void finish()}>I finished this book</button> : <button className="button" onClick={() => void goTo(position + 1)}>Next chapter</button>}
      </nav>
    </>
  );

  return (
    <div className="reader" data-theme={theme} data-lamp={lamp.on ? "on" : "off"} data-reading={reading ? "" : undefined} data-mood={mood ?? undefined} style={style}>
      <BeeLamp on={lamp.on} turns={lamp.turns} outfit={theme} />
      <header className="reader-bar">
        <Link href="/library" className="bar-button" onClick={() => void save()}>Library</Link>
        <span className="bar-title" lang={lang}>{book.title}</span>
        <button className="bar-button" aria-expanded={panel === "contents"} onClick={() => setPanel(panel === "contents" ? null : "contents")}>Contents</button>
        <button className="bar-button lamp-switch" aria-pressed={!lamp.on} aria-label="Dim the room" title={lamp.on ? "Dim the room" : "Lamp on"} onClick={() => setLamp({ on: !lamp.on, turns: lamp.turns + 1 })}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M8 3h8l4 9H4ZM12 12v8M8 20.5h8" /></svg>
        </button>
        {lang && (
          <button className="bar-button lamp-switch" aria-pressed={reading !== null} aria-label="Read to me" title={reading ? "Stop reading to me" : "Read to me"} onClick={readToMe}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /></svg>
          </button>
        )}
        {lang && (
          <button className="bar-button roomy-only" aria-label="Side by side" title="See this page in another language" aria-expanded={panel === "side"} onClick={() => setPanel(panel === "side" ? null : "side")}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M3.5 5h17v14h-17ZM12 5v14M6.5 9h2.5M6.5 12.5h2.5M15 9h2.5M15 12.5h2.5" /></svg>
          </button>
        )}
        <button className="bar-button" aria-label="Bookmark" title="Bookmark this place" onClick={() => void bookmark()}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M7 4h10v16l-5-4-5 4Z" /></svg>
        </button>
        <button className="bar-button" aria-expanded={panel === "settings"} onClick={() => setPanel(panel === "settings" ? null : "settings")}>Display</button>
      </header>

      {panel === "contents" && (
        <Contents bookId={item.book_id} chapters={chapters} position={position} annotations={annotations} lang={lang} onGo={(c, p, offset) => void goTo(c, p, { offset })} onRemove={(id) => void removeAnnotation(id)} onClose={() => setPanel(null)} />
      )}
      {panel === "settings" && (
        <ReaderSettings settings={settings} change={change} changeView={changeView} mode={mode} changeMode={changeMode} genre={analysis.genre} override={override} changeTheme={(t) => void changeTheme(t)} mood={mood} onSide={lang && (() => setPanel("side"))} onClose={() => setPanel(null)} />
      )}

      {panel === "side" && (
        <SideBySide
          bookId={item.book_id} chapter={position} paragraphs={paragraphs} lang={lang} language={language} showing={showing} onClose={() => setPanel(null)}
          onTurn={(by) => (scrolling ? window.scrollBy({ top: by * window.innerHeight * 0.8 }) : pages.current?.turn(by))}
        />
      )}

      {panel === "bee" && (
        <BeeChat
          bookId={item.book_id} chapter={position} place={place} language={language} isStudy={analysis.genre === "study"} outfit={theme}
          ask={ask} onAsked={() => setAsk(null)} onGo={(c, p) => void goTo(c, p)} onTalk={() => setPanel("talk")} onClose={() => setPanel(null)}
        />
      )}

      {panel === "listen" && (
        <Listen bookId={item.book_id} chapter={position} chapterTitle={chapters[position]} language={language} outfit={theme} openSaved={tour !== null}
          onClose={() => {
            setPanel(null);
            setTour((now) => now && nextStep(now, "closed the episode"));
          }}
        />
      )}

      {panel === "quiz" && (
        <Quiz
          bookId={item.book_id} chapter={position} chapterTitle={chapters[position]} language={language} outfit={theme}
          onGo={(p) => void goTo(position, p, { keepPanel: true })} onTalk={() => setPanel("talk")} onClose={() => setPanel(null)}
        />
      )}

      {panel === "explain" && (
        <ExplainBack
          bookId={item.book_id} chapter={position} chapterTitle={chapters[position]} language={language} outfit={theme}
          onGo={(p) => void goTo(position, p, { keepPanel: true })} onTalk={() => setPanel("talk")} onClose={() => setPanel(null)}
        />
      )}

      {panel === "talk" && (
        <Talk
          bookId={item.book_id} chapter={position} chapterTitle={chapters[position]} language={language} isStudy={analysis.genre === "study"} outfit={theme}
          onKept={(id) => {
            setKeptCard(id);
            setTour((now) => now && nextStep(now, "kept a card"));
          }}
          onUsed={() => setTour((now) => now && nextStep(now, "used the card"))}
          onClose={(waiting, spoken) => {
            setPanel(null);
            if (spoken) setTour((now) => now && nextStep(now, "talked"));
            if (waiting && !tour) setMessage("Conversation saved. You can make a card from it in Library, under Cards.");
          }}
        />
      )}

      <main onClick={moveVoice}>
        {tour && !reading && <Tour step={tour} cardId={keptCard} onListen={() => setPanel("listen")} onTalk={() => setPanel("talk")} onClose={() => setTour(null)} />}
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
        {scrolling ? (
          <>
            <div className="chapter-head atmosphere"><div>{heading}</div><Bee outfit={theme} size={104} label /></div>
            <div className="book-text" ref={text} lang={lang}>
              {paragraphs.map((paragraph, i) => <Passage key={i} index={i} text={paragraph} kind={styles[i]} marks={here} lang={lang} linked={visiting && i === startAt} spoken={spoken === i} />)}
            </div>
            {closing}
          </>
        ) : (
          <Book
            paragraphs={paragraphs} styles={styles} marks={here} lang={lang} startAt={openAt} linked={visiting ? startAt : null} spoken={spoken}
            layoutKey={`${settings.size}/${settings.spacing}/${theme}`} rootRef={text} handle={pages} onPlace={move} onOpen={showOpen}
            hasPrevious={position > 0} hasNext={!last} onEdge={(direction) => void goTo(position + direction)} chapterLabel={number}
            title={<><Bee outfit={theme} size={104} label />{heading}</>} end={closing}
          />
        )}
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
            <button className="button" disabled={!writing.note.trim() || speaking}>Save note</button>
            <SayIt note language={language} about={{ bookId: item.book_id, chapter: position }} onBusy={setSpeaking}
              onText={(said) => setWriting((now) => now && { ...now, note: `${now.note} ${said}`.trim().slice(0, 5000) })} />
            <button type="button" className="button quiet" onClick={() => { setWriting(null); setSpeaking(false); }}>Cancel</button>
          </div>
        </form>
      )}
      {reading && (
        <ReadAloud
          bookId={item.book_id} chapter={position} title={chapters[position]} bookTitle={book.title} paragraphs={paragraphs} outfit={theme} page={text}
          from={reading} hold={panel === "listen" || panel === "talk"} onPlace={follow}
          onNext={last ? undefined : () => void goTo(position + 1)} onTalk={extra ? undefined : () => { stopReading(); setPanel("talk"); }} onClose={stopReading}
        />
      )}
      <BeeJar outfit={theme} home={settings.jar} onHome={(jar) => change({ jar })} onOpen={() => openBee()} hidden={picked.length > 0 || writing !== null || panel !== null} />
      <p className="toast" role="status" key={message} hidden={!message} onAnimationEnd={() => setMessage("")}>{message}</p>
    </div>
  );
}
