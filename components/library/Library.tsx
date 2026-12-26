"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import playStyles from "@/components/play/play.module.css";
import { createClient } from "@/lib/supabase/client";
import { THEMES, THEME_KEYS, type ThemeKey } from "@/lib/themes";
import type { LibraryItem, Shelf } from "@/lib/types";
import { AddBook } from "./AddBook";
import { BookCover } from "./BookCover";
import { EditBook } from "./EditBook";
import { LibraryTabs } from "./LibraryTabs";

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

/** `lockedOut` is true while the lock is on. Only the book the reader was in stays open. */
export function Library({ items, readerId, lockedOut = false, openBook = null }: { items: LibraryItem[]; readerId: string; lockedOut?: boolean; openBook?: string | null }) {
  const router = useRouter();
  const [shelf, setShelf] = useState<Shelf | "all">("all");
  const [genre, setGenre] = useState("all");
  const [author, setAuthor] = useState("all");
  const [sort, setSort] = useState<keyof typeof SORTS>("recent");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<LibraryItem | null>(null);
  const [error, setError] = useState("");

  const authors = useMemo(() => {
    const list = items.map((i) => i.books.author.trim()).filter(Boolean);
    return Array.from(new Set(list)).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return items
      .filter((item) => shelf === "all" || item.shelf === shelf)
      .filter((item) => genre === "all" || item.books.genre === genre)
      .filter((item) => author === "all" || item.books.author.trim().toLowerCase() === author.toLowerCase())
      .filter((item) => !words || item.books.title.toLowerCase().includes(words))
      .sort(SORTS[sort].compare);
  }, [items, shelf, genre, author, sort, search]);

  const hasActiveFilters = shelf !== "all" || genre !== "all" || author !== "all" || search.trim() !== "";
  const resetFilters = () => {
    setShelf("all");
    setGenre("all");
    setAuthor("all");
    setSearch("");
  };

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
          <div className="filter-system">
            {/* Shelf criteria bar */}
            <div className="criteria-shelf-bar">
              <div className="tabs" role="group" aria-label="Filter by reading shelf">
                {SHELVES.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={shelf === key}
                    onClick={() => setShelf(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Responsive search & filter criteria controls */}
            <div className="criteria-controls">
              <div className="search-bar-wrap">
                <span className="search-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </span>
                <input
                  type="search"
                  className="search-input"
                  placeholder="Search books by title…"
                  aria-label="Search books by title"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="search-clear-btn"
                    onClick={() => setSearch("")}
                    aria-label="Clear search text"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="criteria-dropdowns">
                {authors.length > 0 && (
                  <div className="criteria-select-wrap">
                    <label className="criteria-label" htmlFor="filter-author">Author</label>
                    <select
                      id="filter-author"
                      aria-label="Filter by author"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                    >
                      <option value="all">All authors ({authors.length})</option>
                      {authors.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="criteria-select-wrap">
                  <label className="criteria-label" htmlFor="filter-genre">Genre</label>
                  <select
                    id="filter-genre"
                    aria-label="Filter by genre"
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                  >
                    <option value="all">All genres</option>
                    {THEME_KEYS.map((key) => (
                      <option key={key} value={key}>{THEMES[key].name}</option>
                    ))}
                  </select>
                </div>

                <div className="criteria-select-wrap">
                  <label className="criteria-label" htmlFor="filter-sort">Sort by</label>
                  <select
                    id="filter-sort"
                    aria-label="Sort by"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}
                  >
                    {Object.entries(SORTS).map(([key, { label }]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Active Criteria Chips & Reset */}
            {hasActiveFilters && (
              <div className="active-criteria-bar" aria-label="Active filter criteria">
                <span className="active-criteria-title">Active criteria:</span>
                <div className="active-criteria-chips">
                  {shelf !== "all" && (
                    <button type="button" className="criteria-chip" onClick={() => setShelf("all")}>
                      Shelf: {SHELVES.find((s) => s.key === shelf)?.label} ✕
                    </button>
                  )}
                  {author !== "all" && (
                    <button type="button" className="criteria-chip" onClick={() => setAuthor("all")}>
                      Author: {author} ✕
                    </button>
                  )}
                  {genre !== "all" && (
                    <button type="button" className="criteria-chip" onClick={() => setGenre("all")}>
                      Genre: {genre in THEMES ? THEMES[genre as ThemeKey].name : genre} ✕
                    </button>
                  )}
                  {search.trim() !== "" && (
                    <button type="button" className="criteria-chip" onClick={() => setSearch("")}>
                      Title: &ldquo;{search}&rdquo; ✕
                    </button>
                  )}
                  <button type="button" className="criteria-reset-link" onClick={resetFilters}>
                    Reset all
                  </button>
                </div>
              </div>
            )}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {shown.length === 0 ? (
            <p className="muted">No books match. Try another shelf or search.</p>
          ) : (
            <ul className="shelf">
              {shown.map((item) => (
                <li key={item.book_id}>
                  {lockedOut && item.book_id !== openBook ? (
                    <div className={playStyles.closed} aria-label={`${item.books.title} is closed while you are out of lives`}>
                      <BookCover book={item.books} theme={item.theme_override ?? item.books.genre} />
                      <span className={playStyles.closedLabel}>Locked. Opens when the timer ends.</span>
                    </div>
                  ) : (
                    <Link href={`/read/${item.book_id}`} aria-label={`Read ${item.books.title}`}>
                      <BookCover book={item.books} theme={item.theme_override ?? item.books.genre} />
                    </Link>
                  )}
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
      {editing && <EditBook key={editing.book_id} item={editing} isOwner={editing.books.owner_id === readerId} onClose={() => setEditing(null)} />}
    </>
  );
}
