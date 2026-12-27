import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar/Avatar";
import { Bee } from "@/components/bee/Bee";
import { BookCover } from "@/components/library/BookCover";
import { ReadyBooks } from "@/components/library/ReadyBooks";
import { CardTile } from "@/components/cards/CardTile";
import { CARD_COLUMNS, type Card } from "@/lib/cards/types";
import { Today } from "@/components/play/Today";
import { NextRead } from "@/components/insights/NextRead";
import { getDays, getWeek } from "@/lib/insights/load";
import { recommend } from "@/lib/insights/recommend";
import { getLibrary, getReadyBooks } from "@/lib/library";
import { today } from "@/lib/recall/types";
import { NEW_DAY, type PlayStatus } from "@/lib/play/types";
import { requireReader } from "@/lib/supabase/server";
import { themeStyle } from "@/lib/themes";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const { supabase, reader } = await requireReader();
  const [library, { data: profile }, { data: newest }, { data: play }, { count: due }, days] = await Promise.all([
    getLibrary(supabase),
    supabase.from("profiles").select("display_name, avatar, daily_minutes, favourite_genres, level, language").eq("id", reader.id).maybeSingle(),
    supabase.from("cards").select(CARD_COLUMNS).eq("user_id", reader.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc("play_status"),
    supabase.from("reviews").select("id", { count: "exact", head: true }).lte("due", today()),
    getDays(supabase, reader.id),
  ]);
  const [ready, week] = await Promise.all([getReadyBooks(supabase, library), getWeek(supabase, reader.id, days)]);
  const card = newest as unknown as Card | null;
  const current = library.find((item) => item.shelf === "reading");
  const others = library.filter((item) => item !== current && item.shelf !== "finished").slice(0, 4);
  // A suggestion helps between books, and near the end of one.
  const suggestion = library.length > 0 && (!current || current.percent >= 80)
    ? recommend(library, ready, { favourite_genres: profile?.favourite_genres ?? [], level: profile?.level ?? "beginner", language: profile?.language ?? "en" }) : null;
  const theme = current ? (current.theme_override ?? current.books.genre) : "general";

  return (
    <>
      <div className="hello">
        {profile?.avatar && <Link href="/profile" aria-label="Your profile"><Avatar traits={profile.avatar} size={56} /></Link>}
        <h1>{profile?.display_name ? `Hello, ${profile.display_name}` : "Hello, reader"}</h1>
      </div>
      {current ? (
        <section className="continue" data-theme={theme} style={themeStyle(theme)}>
          <div className="continue-body">
            <span className="continue-label">Current reading</span>
            <h2 className="book-title">{current.books.title}</h2>
            <div className="continue-progress">
              <progress max={100} value={current.percent} aria-label={`${current.percent}% read`} />
              <span>{current.percent}% read</span>
            </div>
            <Link className="button" href={`/read/${current.book_id}`}>Continue reading</Link>
          </div>
          <Bee outfit={theme} size={110} />
        </section>
      ) : (
        <section className="empty">
          <Bee size={132} />
          <h2>{library.length ? "Pick something to read" : "Your first book goes here"}</h2>
          <p>{library.length ? "Open any book in your library to pick up where you left off." : "Pick a free classic below, or add your own PDF, EPUB, TXT or DOCX file."}</p>
          <Link className="button" href="/library">{library.length ? "Open library" : "Add your own book"}</Link>
        </section>
      )}
      {library.length === 0 && <ReadyBooks books={ready} />}
      {library.length > 0 && <Today status={(play as PlayStatus | null) ?? NEW_DAY} goal={profile?.daily_minutes ?? 10} due={due ?? 0} />}
      {week.active > 0 && (
        <section className="notice row spread">
          <span>This week: <strong>{week.minutes} {week.minutes === 1 ? "minute" : "minutes"}</strong> of reading, {week.talks} {week.talks === 1 ? "conversation" : "conversations"} and {week.cards} {week.cards === 1 ? "card" : "cards"}.</span>
          <Link href="/insights">See your week</Link>
        </section>
      )}
      {suggestion && <NextRead next={suggestion} />}
      {card && (
        <section className="stack">
          <h2>Your newest card</h2>
          <CardTile card={card} />
          <Link href="/library/cards">See all your cards</Link>
        </section>
      )}
      {others.length > 0 && (
        <section>
          <h2>Also in your library</h2>
          <ul className="shelf">
            {others.map((item) => (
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
        <p className="notice">You can open this library only in this browser. <Link href="/profile#account">Add an account</Link> to keep it.</p>
      )}
    </>
  );
}
