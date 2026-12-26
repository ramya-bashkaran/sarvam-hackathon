import type { Metadata } from "next";
import Link from "next/link";
import { Lives } from "@/components/play/Lives";
import { WordSource } from "@/components/games/WordSource";
import { isExtra } from "@/lib/books/extras";
import { ABOUT, GAMES } from "@/lib/games/types";
import { getLibrary } from "@/lib/library";
import { LIVES_FROM_GAMES, MAX_LIVES, NEW_DAY, type PlayStatus } from "@/lib/play/types";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Games" };

export default async function PlayPage({ searchParams }: { searchParams: Promise<{ book?: string; chapter?: string }> }) {
  const { supabase } = await requireReader();
  const [{ book, chapter }, library, { data: play }] = await Promise.all([searchParams, getLibrary(supabase), supabase.rpc("play_status")]);
  const status = (play as PlayStatus | null) ?? NEW_DAY;
  const item = library.find((i) => i.book_id === book) ?? library.find((i) => i.shelf === "reading") ?? library[0];
  const { data: rows } = item
    ? await supabase.from("chapters").select("position, title").eq("book_id", item.book_id).lte("position", item.furthest_chapter).order("position")
    : { data: [] };
  const chapters = ((rows ?? []) as { position: number; title: string }[]).filter((c) => !isExtra(c.title));
  const wanted = item?.book_id === book && chapter !== undefined ? Number(chapter) : item?.chapter_position;
  const at = chapters.find((c) => c.position === wanted) ?? chapters.at(-1);
  const left = LIVES_FROM_GAMES - status.livesWon;

  return (
    <>
      <h1>Games</h1>
      <div className="card stack">
        <Lives left={status.lives} size={26} />
        <p>{status.lives >= MAX_LIVES ? "You have all your lives. A win still earns XP." : left > 0 ? `Win a game to get a life back. You can win ${left} more today.` : "You've won back three lives today. The rest return tomorrow morning."}</p>
      </div>
      {item && at && <WordSource books={library.map((i) => ({ id: i.book_id, title: i.books.title }))} book={item.book_id} chapters={chapters} chapter={at.position} />}
      <ul className="games">
        {GAMES.map((kind) => {
          const { name, how, words } = ABOUT[kind];
          const ready = !words || (item && at);
          return (
            <li key={kind} className="card">
              <h2>{name}</h2>
              <p>{how}</p>
              {ready
                ? <Link className="button" href={words ? `/play/${kind}?book=${item!.book_id}&chapter=${at!.position}` : `/play/${kind}`} aria-label={`Play ${name}`}>Play</Link>
                : <p className="muted small"><Link href="/library">Add a book</Link> and read a little to play this one.</p>}
            </li>
          );
        })}
      </ul>
    </>
  );
}
