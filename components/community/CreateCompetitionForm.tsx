"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  COMPETITION_TYPES, GENRES, TYPE_ABOUT, TYPE_LABELS, defaultScoring, scoringKeys,
  type CompetitionType, type Scoring,
} from "@/lib/community/scoring";
import styles from "./Compete.module.css";
import { asLanguage } from "@/lib/languages";

export interface MyClub { id: string; name: string }
export interface MyBook { id: string; title: string; language: string; reached: number; chapters: number; ready: boolean }

const KEY_LABELS: Record<string, string> = {
  chapter: "Per chapter", quiz: "Per quiz", mystery: "Per mystery", room: "Per room session", battle: "Per right answer", speed: "Speed bonus (up to)",
};

const toLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function CreateCompetitionForm({ clubs, books }: { clubs: MyClub[]; books: MyBook[] }) {
  const router = useRouter();
  const [type, setType] = useState<CompetitionType>("individual");
  const [title, setTitle] = useState("");
  const [about, setAbout] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [genre, setGenre] = useState<(typeof GENRES)[number]>("general");
  const [starts, setStarts] = useState(() => toLocal(new Date()));
  const [ends, setEnds] = useState(() => toLocal(new Date(new Date().getTime() + 7 * 86_400_000)));
  const [scoring, setScoring] = useState<Scoring>(defaultScoring("individual"));
  const [groupId, setGroupId] = useState(clubs[0]?.id ?? "");
  const [bookId, setBookId] = useState(books[0]?.id ?? "");
  const [chapter, setChapter] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The questions show what a book says, so a battle anyone can join needs a ready book.
  const choices = visibility === "public" ? books.filter((b) => b.ready) : books;
  const book = choices.find((b) => b.id === bookId) ?? choices[0];
  const weekly = type === "weekly_league";

  function pick(next: CompetitionType) {
    setType(next);
    setScoring(defaultScoring(next));
    setError(null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (type === "club" && !groupId) return setError("Only a club admin can start a club competition. Join or start a club first.");
    if (type === "quiz_battle" && !book) return setError("Add a ready book to your library and read a chapter first. For one of your own books, make the battle private.");
    setBusy(true);
    const response = await fetch("/api/community/compete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title, about, type, visibility, genre, scoring,
        startsAt: new Date(starts).toISOString(), endsAt: new Date(ends).toISOString(),
        ...(type === "club" ? { groupId } : {}),
        ...(type === "quiz_battle" ? { bookId: book?.id, chapter: Math.min(chapter, book?.reached ?? 0), language: asLanguage(book?.language) } : {}),
      }),
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { id?: string; error?: string; message?: string } | null;
    setBusy(false);
    if (!response?.ok || !body?.id) return setError(body?.message ?? body?.error ?? "We couldn't start the competition. Try again.");
    router.push(`/community/compete/${body.id}`);
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <h1>Start a competition</h1>
      <fieldset className={styles.field}>
        <legend>What kind?</legend>
        <div className={styles.types}>
          {COMPETITION_TYPES.map((t) => (
            <button key={t} type="button" className={styles.type} aria-pressed={type === t} onClick={() => pick(t)}>
              {TYPE_LABELS[t]}
              <small>{TYPE_ABOUT[t]}</small>
            </button>
          ))}
        </div>
      </fieldset>

      <label className={styles.field}>
        Name
        <input value={title} onChange={(e) => setTitle(e.target.value)} minLength={3} maxLength={80} required />
      </label>
      <label className={styles.field}>
        About (optional)
        <textarea value={about} onChange={(e) => setAbout(e.target.value)} maxLength={400} rows={3} />
      </label>

      {type === "club" && (
        <label className={styles.field}>
          Your club
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)} required>
            {clubs.length === 0 && <option value="">You don&apos;t run a club yet</option>}
            {clubs.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
      )}

      {type === "quiz_battle" && (
        <>
          <label className={styles.field}>
            Book
            <select value={book?.id ?? ""} onChange={(e) => { setBookId(e.target.value); setChapter(0); }}>
              {choices.length === 0 && <option value="">No books yet</option>}
              {choices.map((b) => (
                <option key={b.id} value={b.id}>{b.title}</option>
              ))}
            </select>
            {visibility === "public" && books.some((b) => !b.ready) && <small className="muted">For one of your own books, choose &ldquo;Only people I invite&rdquo; below.</small>}
          </label>
          <label className={styles.field}>
            Chapter (only ones you&apos;ve reached)
            <select value={chapter} onChange={(e) => setChapter(Number(e.target.value))}>
              {Array.from({ length: (book?.reached ?? 0) + 1 }, (_, i) => (
                <option key={i} value={i}>Chapter {i + 1}</option>
              ))}
            </select>
          </label>
        </>
      )}

      {!weekly && (
        <label className={styles.field}>
          Starts
          <input type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} required />
        </label>
      )}
      {weekly ? (
        <p className="muted">A weekly league always runs a full week, Monday to Monday (India time).</p>
      ) : (
        <label className={styles.field}>
          Ends
          <input type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} required />
        </label>
      )}

      <label className={styles.field}>
        Who can see it?
        <select value={visibility} onChange={(e) => setVisibility(e.target.value as "public" | "private")}>
          <option value="public">Anyone in the community</option>
          <option value="private">Only people I invite</option>
        </select>
      </label>
      <label className={styles.field}>
        Genre
        <select value={genre} onChange={(e) => setGenre(e.target.value as (typeof GENRES)[number])}>
          {GENRES.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
      </label>

      <fieldset className={styles.field}>
        <legend>Points</legend>
        <div className={styles.scoring}>
          {scoringKeys(type).map((key) => (
            <label key={key} className={styles.field}>
              {KEY_LABELS[key]}
              <input
                type="number" min={0} max={200} value={scoring[key] ?? 0}
                onChange={(e) => setScoring({ ...scoring, [key]: Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0))) })}
              />
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="submit" className="button" disabled={busy}>{busy ? (type === "quiz_battle" ? "Writing questions..." : "Starting...") : "Start"}</button>
        <button type="button" className="button quiet" onClick={() => router.back()}>Cancel</button>
      </div>
    </form>
  );
}
