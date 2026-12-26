"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { THEMES, THEME_KEYS } from "@/lib/themes";
import type { Book, LibraryItem, Shelf } from "@/lib/types";
import { AddBook } from "./AddBook";
import { BookCover } from "./BookCover";
import { EditBook } from "./EditBook";
import { LibraryTabs } from "./LibraryTabs";
import { ReadyBooks } from "./ReadyBooks";

const SHELVES: { key: Shelf | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "reading", label: "Reading" },
  { key: "want", label: "Want to read" },
  { key: "finished", label: "Finished" },
];

const SORTS = {
  recent: { label: "Recently opened", compare: (a: LibraryItem, b: LibraryItem) => (b.last_opened_at ?? b.added_at).localeCompare(a.last_opened_at ?? a.added_at) },
  title: { label: "Title", compare: (a: LibraryItem, b: LibraryItem) => a.books.title.localeCompare(b.books.title) },
  author: { label: "Author", compare: (a: LibraryItem, b: LibraryItem) => a.books.author.localeCompare(b.books.author) },
  added: { label: "Newest", compare: (a: LibraryItem, b: LibraryItem) => b.added_at.localeCompare(a.added_at) },
};

export function Library({ items, ready, readerId }: { items: LibraryItem[]; ready: Book[]; readerId: string }) {
  const router = useRouter();
  const [shelf, setShelf] = useState<Shelf | "all">("all");
  const [genre, setGenre] = useState("all");
  const [sort, setSort] = useState<keyof typeof SORTS>("recent");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<LibraryItem | null>(null);
  const [error, setError] = useState("");

  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return items
      .filter((item) => shelf === "all" || item.shelf === shelf)
      .filter((item) => genre === "all" || item.books.genre === genre)
      .filter((item) => !words || `${item.books.title} ${item.books.author}`.toLowerCase().includes(words))
      .sort(SORTS[sort].compare);
  }, [items, shelf, genre, sort, search]);

  async function move(item: LibraryItem, to: Shelf) {
    const { error } = await createClient().from("library_entries").update({ shelf: to }).eq("book_id", item.book_id).eq("user_id", item.user_id);
    setError(error ? "We couldn't move that book. Try again." : "");
    if (!error) router.refresh();
  }

  return (
    <>
      <h1>Library</h1>
      <LibraryTabs current="books" />
      <AddBook />
      {items.length > 0 && (
        <>
          <div className="filters">
            <div className="tabs" role="group" aria-label="Shelf">
              {SHELVES.map(({ key, label }) => (
                <button key={key} aria-pressed={shelf === key} onClick={() => setShelf(key)}>{label}</button>
              ))}
            </div>
            <input type="search" placeholder="Search title or author" aria-label="Search your library" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select aria-label="Genre" value={genre} onChange={(e) => setGenre(e.target.value)}>
              <option value="all">All genres</option>
              {THEME_KEYS.map((key) => <option key={key} value={key}>{THEMES[key].name}</option>)}
            </select>
            <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}>
              {Object.entries(SORTS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {shown.length === 0 ? (
            <p className="muted">No books match. Try another shelf or search.</p>
          ) : (
            <ul className="shelf">
              {shown.map((item) => (
                <li key={item.book_id}>
                  <Link href={`/read/${item.book_id}`} aria-label={`Read ${item.books.title}`}>
                    <BookCover book={item.books} theme={item.theme_override ?? item.books.genre} />
                  </Link>
                  <progress max={100} value={item.percent} aria-label={`${item.percent}% read`} />
                  <div className="row tight">
                    <select aria-label={`Shelf for ${item.books.title}`} value={item.shelf} onChange={(e) => void move(item, e.target.value as Shelf)}>
                      {SHELVES.slice(1).map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                    </select>
                    <button className="link" aria-label={`Edit ${item.books.title}`} onClick={() => setEditing(item)}>Edit</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <ReadyBooks books={ready} />
      {editing && <EditBook key={editing.book_id} item={editing} isOwner={editing.books.owner_id === readerId} onClose={() => setEditing(null)} />}
    </>
  );
}
