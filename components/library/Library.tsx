"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { MagicSearch } from "@/components/search/MagicSearch";
import magic from "@/components/search/MagicSearch.module.css";
import { Results } from "@/components/search/Results";
import { useSearch } from "@/components/search/useSearch";
import type { DriveNotice } from "@/lib/account";
import { MAX_SEARCH } from "@/lib/search/types";
import { createClient } from "@/lib/supabase/client";
import { THEMES, THEME_KEYS, type ThemeKey } from "@/lib/themes";
import type { Book, LibraryItem, Shelf } from "@/lib/types";
import { AddBook } from "./AddBook";
import { BookCover } from "./BookCover";
import { EditBook } from "./EditBook";
import { LibraryHero, LibraryIntro, LibraryStats } from "./LibraryIntro";
import { ReadyBooks } from "./ReadyBooks";

const SHELVES: { key: Shelf | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "reading", label: "Reading" },
  { key: "want", label: "Want to read" },
  { key: "finished", label: "Finished" },
];

const STATUS: Record<Shelf, string> = { reading: "Reading", want: "Want to read", finished: "Finished ✓" };

const SORTS = {
  recent: { label: "Recently opened", compare: (a: LibraryItem, b: LibraryItem) => (b.last_opened_at ?? b.added_at).localeCompare(a.last_opened_at ?? a.added_at) },
  title: { label: "Title", compare: (a: LibraryItem, b: LibraryItem) => a.books.title.localeCompare(b.books.title) },
  author: { label: "Author", compare: (a: LibraryItem, b: LibraryItem) => a.books.author.localeCompare(b.books.author) },
  added: { label: "Newest", compare: (a: LibraryItem, b: LibraryItem) => b.added_at.localeCompare(a.added_at) },
};

export function Library({ items, ready, readerId, drive }: { items: LibraryItem[]; ready: Book[]; readerId: string; drive?: DriveNotice }) {
  const router = useRouter();
  const [shelf, setShelf] = useState<Shelf | "all">("all");
  const [genre, setGenre] = useState("all");
  const [author, setAuthor] = useState("all");
  const [sort, setSort] = useState<keyof typeof SORTS>("recent");
  const [search, setSearch] = useState("");
  const inside = useSearch();
  const [editing, setEditing] = useState<LibraryItem | null>(null);
  const [error, setError] = useState("");

  const counts = useMemo(() => ({
    reading: items.filter((i) => i.shelf === "reading").length,
    finished: items.filter((i) => i.shelf === "finished").length,
    next: items.filter((i) => i.shelf === "reading").sort(SORTS.recent.compare)[0],
  }), [items]);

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
      .filter((item) => !words || `${item.books.title} ${item.books.author}`.toLowerCase().includes(words))
      .sort(SORTS[sort].compare);
  }, [items, shelf, genre, author, sort, search]);

  /** Titles are filtered while typing. Searching inside the books waits until it's asked. */
  function typed(text: string) {
    setSearch(text);
    if (!text.trim()) inside.clear();
  }

  const hasActiveFilters = shelf !== "all" || genre !== "all" || author !== "all" || search.trim() !== "";
  const resetFilters = () => {
    setShelf("all");
    setGenre("all");
    setAuthor("all");
    typed("");
  };

  async function move(item: LibraryItem, to: Shelf) {
    const { error } = await createClient().from("library_entries").update({ shelf: to }).eq("book_id", item.book_id).eq("user_id", item.user_id);
    setError(error ? "We couldn't move that book. Try again." : "");
    if (!error) router.refresh();
  }

  return (
    <>
      <LibraryIntro current="books" subtitle="Every book is a new world waiting to be explored." />
      <AddBook drive={drive} />
      {items.length > 0 && (
        <>
          <LibraryStats stats={[{ label: "Total books", value: items.length }, { label: "Currently reading", value: counts.reading }, { label: "Finished", value: counts.finished }]} />
          {counts.next && (
            <LibraryHero
              tag="Pick up where you left off"
              title={counts.next.books.title}
              text={counts.next.percent > 0 ? `You are ${counts.next.percent}% of the way through. A little reading every day takes you a long way.` : "Your next chapter awaits."}
              href={`/read/${counts.next.book_id}`}
              action="Continue reading"
              theme={counts.next.theme_override ?? counts.next.books.genre}
            />
          )}
          <div className="lib-section-head">
            <h2>Explore your collection</h2>
            <span className="muted" aria-live="polite">{shown.length} {shown.length === 1 ? "book" : "books"}</span>
          </div>
          <div className="filter-system">
            <div className="criteria-shelf-bar">
              <div className="tabs" role="group" aria-label="Shelf">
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

            <MagicSearch
              text={search}
              onText={typed}
              maxLength={MAX_SEARCH}
              label={search.trim() ? `Searching: ${search.trim()}` : "Search your library…"}
              placeholder="A title, or something you remember"
              inputLabel="Search your library"
              applyLabel="Show books"
              onSubmit={() => inside.run(search)}
              onClear={resetFilters}
            >
              <div className={magic.pair}>
                {authors.length > 0 && (
                  <label className={magic.field}>
                    <span>Author</span>
                    <select value={author} onChange={(e) => setAuthor(e.target.value)}>
                      <option value="all">All authors ({authors.length})</option>
                      {authors.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label className={magic.field}>
                  <span>Sort by</span>
                  <select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}>
                    {Object.entries(SORTS).map(([key, { label }]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <fieldset className={magic.field}>
                <legend>Choose your genre</legend>
                <div className={magic.options}>
                  <button type="button" className={magic.chip} aria-pressed={genre === "all"} onClick={() => setGenre("all")}>All genres</button>
                  {THEME_KEYS.map((key) => (
                    <button key={key} type="button" className={magic.chip} aria-pressed={genre === key} onClick={() => setGenre(genre === key ? "all" : key)}>
                      {THEMES[key].name}
                    </button>
                  ))}
                </div>
              </fieldset>
            </MagicSearch>

            {hasActiveFilters && (
              <div className="active-criteria-bar" aria-label="Filters in use">
                <span className="active-criteria-title">Showing:</span>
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
                    <button type="button" className="criteria-chip" onClick={() => typed("")}>
                      Search: &ldquo;{search}&rdquo; ✕
                    </button>
                  )}
                  <button type="button" className="criteria-reset-link" onClick={resetFilters}>
                    Clear all
                  </button>
                </div>
              </div>
            )}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {search.trim().length > 1 && (
            <section className="inside-books" aria-labelledby="inside-books">
              <h2 id="inside-books">Inside your books</h2>
              {inside.answer?.query === search.trim() || inside.busy || inside.problem ? <Results search={inside} /> : (
                <button type="button" className="button quiet" onClick={() => inside.run(search)}>Find “{search.trim()}” in your books, notes and cards</button>
              )}
            </section>
          )}
          {shown.length === 0 ? (
            <p className="muted">No books match. Try another shelf or search.</p>
          ) : (
            <ul className="shelf">
              {shown.map((item) => {
                const theme = item.theme_override ?? item.books.genre;
                return (
                  <li key={item.book_id}>
                    <div className="book-cover">
                      <Link href={`/read/${item.book_id}`} aria-label={`Read ${item.books.title}`}>
                        <BookCover book={item.books} theme={theme} />
                      </Link>
                      <span className="book-status">{STATUS[item.shelf]}</span>
                    </div>
                    <div className="book-progress"><span>Reading progress</span><span>{item.percent}%</span></div>
                    <progress max={100} value={item.percent} aria-label={`${item.percent}% read`} />
                    <span className="book-genre">{THEMES[theme].name}</span>
                    <div className="row tight">
                      <select aria-label={`Shelf for ${item.books.title}`} value={item.shelf} onChange={(e) => void move(item, e.target.value as Shelf)}>
                        {SHELVES.slice(1).map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                      </select>
                      <button className="link" aria-label={`Edit ${item.books.title}`} onClick={() => setEditing(item)}>Edit</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <ReadyBooks books={ready} />
      {editing && <EditBook key={editing.book_id} item={editing} isOwner={editing.books.owner_id === readerId} onClose={() => setEditing(null)} />}
    </>
  );
}
