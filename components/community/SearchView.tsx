"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/community/EmptyState";
import { MagicSearch } from "@/components/search/MagicSearch";
import magic from "@/components/search/MagicSearch.module.css";
import { GENRES } from "@/lib/community/scoring";
import { GENRE_LABELS, KIND_LABELS, SEARCH_KINDS, searchHref, type SearchItem, type SearchKind, type SearchPage } from "@/lib/community/search";
import styles from "./SearchView.module.css";

const WAIT_MS = 300;

/**
 * The search bar that opens into a panel of filters, and the results it finds.
 */
export function SearchView({ kinds }: { kinds?: SearchKind[] }) {
  const [text, setText] = useState("");
  const [genre, setGenre] = useState<string | null>(null);
  const [picked, setPicked] = useState<SearchKind[]>([]);
  const [page, setPage] = useState<SearchPage | null>(null);
  const [items, setItems] = useState<SearchItem[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const shown = SEARCH_KINDS.filter((k) => !kinds || kinds.includes(k));
  // Nothing picked means every kind the page allows.
  const asked = picked.length > 0 ? picked : kinds;
  const askedKey = asked?.join(",") ?? "";

  // Searches a moment after the reader stops typing, and again when a filter changes.
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const params = new URLSearchParams();
      if (text.trim()) params.set("q", text.trim());
      if (genre) params.set("genre", genre);
      if (askedKey) params.set("kinds", askedKey);
      try {
        const response = await fetch(`/api/community/search?${params}`, { signal: controller.signal });
        const body = (await response.json().catch(() => null)) as (SearchPage & { message?: string }) | null;
        if (!response.ok || !body) throw new Error(body?.message ?? "We couldn't search right now. Try again.");
        setPage(body);
        setItems(body.items);
        setError(null);
      } catch (failed) {
        if (!controller.signal.aborted) setError((failed as Error).message);
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }, text ? WAIT_MS : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, genre, askedKey]);

  async function loadMore() {
    if (!page?.next) return;
    const params = new URLSearchParams({ cursor: String(page.next) });
    if (text.trim() && !page.guessed) params.set("q", text.trim());
    if (page.genre) params.set("genre", page.genre);
    if (askedKey) params.set("kinds", askedKey);
    const response = await fetch(`/api/community/search?${params}`);
    const body = (await response.json().catch(() => null)) as SearchPage | null;
    if (!response.ok || !body) return setError("We couldn't load more. Try again.");
    setPage(body);
    setItems((all) => [...all, ...body.items]);
  }

  function change(update: () => void) {
    update();
    setBusy(true);
  }

  function clear() {
    change(() => {
      setText("");
      setGenre(null);
      setPicked([]);
    });
  }

  const tags = [
    text.trim() && `Search: ${text.trim()}`,
    genre && `Genre: ${GENRE_LABELS[genre as keyof typeof GENRE_LABELS]}`,
    ...picked.map((k) => `Looking for: ${KIND_LABELS[k]}`),
  ].filter(Boolean) as string[];

  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <h1>Find your next reading circle</h1>
        <p>Clubs, reading rooms, book chats and competitions are all waiting to be discovered.</p>
      </div>

      <MagicSearch
        narrow
        text={text}
        onText={(value) => change(() => setText(value))}
        label={text.trim() ? `Searching: ${text.trim()}` : "Search the community…"}
        placeholder="Search by name, book or genre"
        inputLabel="Search the community"
        onClear={clear}
      >
        <fieldset className={magic.field}>
          <legend>Choose your genre</legend>
          <div className={magic.options}>
            <button type="button" className={magic.chip} aria-pressed={genre === null} onClick={() => change(() => setGenre(null))}>All genres</button>
            {GENRES.map((g) => (
              <button key={g} type="button" className={magic.chip} aria-pressed={genre === g} onClick={() => change(() => setGenre(genre === g ? null : g))}>
                {GENRE_LABELS[g]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className={magic.field}>
          <legend>What to look for</legend>
          <div className={magic.options}>
            {shown.map((k) => (
              <button key={k} type="button" className={magic.chip} aria-pressed={picked.includes(k)} onClick={() => change(() => setPicked(picked.includes(k) ? picked.filter((p) => p !== k) : [...picked, k]))}>
                {KIND_LABELS[k]}
              </button>
            ))}
          </div>
        </fieldset>
      </MagicSearch>

      <div className={styles.summary} role="status">
        {tags.length > 0 ? (
          <>
            <p className={styles.note}>Your filters are ready</p>
            <div className={styles.tags}>{tags.map((t) => <span key={t} className={styles.tag}>{t}</span>)}</div>
          </>
        ) : <p className={styles.note}>Your next favourite circle is waiting.</p>}
        {page?.guessed && page.genre && <p className={styles.note}>Nothing matched those words, so here is {GENRE_LABELS[page.genre]}.</p>}
      </div>

      {error && <p role="alert">{error}</p>}
      {busy && !error ? (
        <p className="muted" role="status">Searching...</p>
      ) : items.length === 0 && !error ? (
        <EmptyState title="Nothing found" description="Try other words, or pick a genre above." />
      ) : (
        shown.map((kind) => {
          const group = items.filter((i) => i.kind === kind);
          if (group.length === 0) return null;
          return (
            <section key={kind} className={styles.group} aria-label={KIND_LABELS[kind]}>
              <h2>{KIND_LABELS[kind]}</h2>
              <ul className={styles.list}>
                {group.map((item) => (
                  <li key={`${item.kind}-${item.id}`} className={styles.item}>
                    <Link href={searchHref(item)}>
                      <strong>{item.title}</strong>
                      {item.subtitle && <small>{item.subtitle}</small>}
                      <small>{GENRE_LABELS[item.genre] ?? item.genre}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
      {page?.next && !busy && (
        <div>
          <button type="button" className="button quiet" onClick={() => void loadMore()}>Show more</button>
        </div>
      )}
    </div>
  );
}
