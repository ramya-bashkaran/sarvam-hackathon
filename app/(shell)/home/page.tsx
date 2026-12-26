import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar/Avatar";
import { Bee } from "@/components/bee/Bee";
import { BookCover } from "@/components/library/BookCover";
import { ReadyBooks } from "@/components/library/ReadyBooks";
import { CardTile } from "@/components/cards/CardTile";
import { CARD_COLUMNS, type Card } from "@/lib/cards/types";
import { Today } from "@/components/play/Today";
import { getLibrary, getReadyBooks } from "@/lib/library";
import { today } from "@/lib/recall/types";
import { NEW_DAY, type PlayStatus } from "@/lib/play/types";
import { requireReader } from "@/lib/supabase/server";
import { themeStyle } from "@/lib/themes";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const { supabase, reader } = await requireReader();
  const [library, { data: profile }, { data: newest }, { data: play }, { count: due }] = await Promise.all([
    getLibrary(supabase),
    supabase.from("profiles").select("display_name, avatar, daily_minutes").eq("id", reader.id).maybeSingle(),
    supabase.from("cards").select(CARD_COLUMNS).eq("user_id", reader.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc("play_status"),
    supabase.from("reviews").select("id", { count: "exact", head: true }).lte("due", today()),
  ]);
  const ready = library.length ? [] : await getReadyBooks(supabase, library);
  const card = newest as unknown as Card | null;
  const current = library.find((item) => item.shelf === "reading");
  const next = library.filter((item) => item !== current && item.shelf !== "finished").slice(0, 4);
  const theme = current ? (current.theme_override ?? current.books.genre) : "general";

  return (
    <>
      <div className="hello">
        {profile?.avatar && <Link href="/profile" aria-label="Your profile"><Avatar traits={profile.avatar} size={56} /></Link>}
        <h1>{profile?.display_name ? `Hello, ${profile.display_name}` : "Hello, reader"}</h1>
      </div>
      {current ? (
        <section className="continue" data-theme={theme} style={themeStyle(theme)}>
          <div>
            <h2 className="book-title">{current.books.title}</h2>
            <p>{current.percent}% read</p>
            <progress max={100} value={current.percent} aria-label={`${current.percent}% read`} />
            <Link className="button" href={`/read/${current.book_id}`}>Continue reading</Link>
          </div>
          <Bee outfit={theme} size={132} />
        </section>
      ) : (
        <section className="empty">
          <Bee size={132} />
          <h2>{library.length ? "Pick something to read" : "Your first book goes here"}</h2>
          <p>{library.length ? "Open any book in your library to pick up where you left off." : "Pick a free classic below, or add your own PDF, EPUB, TXT or DOCX file."}</p>
          <Link className="button" href="/library">{library.length ? "Open library" : "Add your own book"}</Link>
        </section>
      )}
      <ReadyBooks books={ready} />
      {library.length > 0 && <Today status={(play as PlayStatus | null) ?? NEW_DAY} goal={profile?.daily_minutes ?? 10} due={due ?? 0} />}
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
