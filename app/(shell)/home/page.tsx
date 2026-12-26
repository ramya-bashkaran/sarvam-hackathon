import type { Metadata } from "next";
import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { BookCover } from "@/components/library/BookCover";
import { getLibrary } from "@/lib/library";
import { requireReader } from "@/lib/supabase/server";
import { themeStyle } from "@/lib/themes";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const { supabase, reader } = await requireReader();
  const [library, { data: profile }] = await Promise.all([
    getLibrary(supabase),
    supabase.from("profiles").select("display_name").eq("id", reader.id).maybeSingle(),
  ]);
  const current = library.find((item) => item.shelf === "reading");
  const next = library.filter((item) => item !== current && item.shelf !== "finished").slice(0, 4);
  const theme = current ? (current.theme_override ?? current.books.genre) : "general";

  return (
    <>
      <h1>{profile?.display_name ? `Hello, ${profile.display_name}` : "Hello, reader"}</h1>
      {current ? (
        <section className="continue" data-theme={theme} style={themeStyle(theme)}>
          <div>
            <h2 className="book-title">{current.books.title}</h2>
            <p>Chapter {current.chapter_position + 1} of {current.books.chapter_count}</p>
            <progress max={100} value={current.percent} aria-label={`${current.percent}% read`} />
            <Link className="button" href={`/read/${current.book_id}`}>Continue reading</Link>
          </div>
          <Bee outfit={theme} size={132} />
        </section>
      ) : (
        <section className="empty">
          <Bee size={132} />
          <h2>{library.length ? "Pick something to read" : "Your first book goes here"}</h2>
          <p>{library.length ? "Open any book in your library to pick up where you left off." : "Add a PDF, EPUB, TXT or DOCX file, and Readora will set the scene."}</p>
          <Link className="button" href="/library">{library.length ? "Open library" : "Add a book"}</Link>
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
