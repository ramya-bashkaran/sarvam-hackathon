import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar/Avatar";
import { Bee } from "@/components/bee/Bee";
import { BookCover } from "@/components/library/BookCover";
import { Hearts } from "@/components/play/Hearts";
import { LockNote } from "@/components/play/LockNote";
import { CardTile } from "@/components/cards/CardTile";
import { CARD_COLUMNS, type Card } from "@/lib/cards/types";
import { getLibrary } from "@/lib/library";
import { getPlayState } from "@/lib/play/server";
import { requireReader } from "@/lib/supabase/server";
import { themeStyle } from "@/lib/themes";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const { supabase, reader } = await requireReader();
  const [library, { data: profile }, { data: newest }, play] = await Promise.all([
    getLibrary(supabase),
    supabase.from("profiles").select("display_name, avatar").eq("id", reader.id).maybeSingle(),
    supabase.from("cards").select(CARD_COLUMNS).eq("user_id", reader.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    getPlayState(supabase),
  ]);
  const card = newest as unknown as Card | null;
  const current = library.find((item) => item.shelf === "reading");
  const next = library.filter((item) => item !== current && item.shelf !== "finished").slice(0, 4);
  const theme = current ? (current.theme_override ?? current.books.genre) : "general";

  return (
    <>
      <div className="hello">
        {profile?.avatar && <Link href="/profile" aria-label="Your profile"><Avatar traits={profile.avatar} size={56} /></Link>}
        <h1>{profile?.display_name ? `Hello, ${profile.display_name}` : "Hello, reader"}</h1>
        <Hearts lives={play.lives} />
        {play.lives < 3 && <Link href="/play">Win a life</Link>}
      </div>
      {play.locked && <LockNote secondsLeft={play.secondsLeft} where="home" />}
      {current ? (
        <section className="continue" data-theme={theme} style={themeStyle(theme)}>
          <div className="continue-body">
            <span className="continue-label">Current reading</span>
            <h2 className="book-title">{current.books.title}</h2>
            <p className="continue-meta">Chapter {current.chapter_position + 1} of {current.books.chapter_count}</p>
            <div className="continue-progress-wrap">
              <progress max={100} value={current.percent} aria-label={`${current.percent}% read`} />
              <span className="continue-percent">{current.percent}%</span>
            </div>
            <Link className="button continue-btn" href={`/read/${current.book_id}`}>Continue reading</Link>
          </div>
          <div className="continue-bee">
            <Bee outfit={theme} size={110} />
          </div>
        </section>
      ) : (
        <section className="empty">
          <Bee size={132} />
          <h2>{library.length ? "Pick something to read" : "Your first book goes here"}</h2>
          <p>{library.length ? "Open any book in your library to pick up where you left off." : "Add a PDF, EPUB, TXT or DOCX file, and Readora will set the scene."}</p>
          <Link className="button" href="/library">{library.length ? "Open library" : "Add a book"}</Link>
        </section>
      )}
      {card && (
        <section className="stack">
          <h2>Your newest card</h2>
          <CardTile card={card} />
          <Link href="/library/cards">See all your cards</Link>
        </section>
      )}
      {next.length > 0 && (
        <section>
          <h2>Also in your library</h2>
          <ul className="shelf">
            {next.map((item) => (
              <li key={item.book_id}>
                <Link href={`/read/${item.book_id}`}>
                  <BookCover book={item.books} theme={item.theme_override ?? item.books.genre} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {reader.isGuest && library.length > 0 && (
        <p className="notice">You can open this library only in this browser. <Link href="/profile">Add your email</Link> to keep it.</p>
      )}
    </>
  );
}
