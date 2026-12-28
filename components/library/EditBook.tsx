"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { THEMES, THEME_KEYS, type ThemeKey } from "@/lib/themes";
import type { LibraryItem } from "@/lib/types";

/** Postgres refuses to delete a book that a club still shares. */
const isOnShelf = (error: unknown) => ["23001", "23503"].includes((error as { code?: string })?.code ?? "");

export function EditBook({ item, isOwner, onClose }: { item: LibraryItem; isOwner: boolean; onClose: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState({ title: item.books.title, author: item.books.author, genre: item.books.genre });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function run(action: PromiseLike<{ error: unknown }>, message: string) {
    setBusy(true);
    const { error } = await action;
    setBusy(false);
    if (error) return setError(isOnShelf(error) ? "This book is on a club's shelf. Ask a club admin to take it off the shelf first." : message);
    router.refresh();
    onClose();
  }

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    void run(createClient().from("books").update({ title: form.title.trim(), author: form.author.trim(), genre: form.genre, ...(form.genre !== item.books.genre && { analysis_status: "done" }) }).eq("id", item.book_id), "We couldn't save that. Try again.");
  };
  const remove = async () => {
    const supabase = createClient();
    setBusy(true);
    // Audio is kept as files, which don't go away with the book.
    const { data: podcasts } = isOwner ? await supabase.from("podcasts").select("id, user_id, lines").eq("book_id", item.book_id) : { data: [] };
    const files = (podcasts ?? []).flatMap((p) => (p.lines as unknown[]).map((_, turn) => `${p.user_id}/${p.id}/${turn}.mp3`));
    if (files.length) await supabase.storage.from("podcasts").remove(files);
    const { data: narrations } = isOwner ? await supabase.from("narrations").select("id, folder, clips").eq("book_id", item.book_id) : { data: [] };
    for (const n of narrations ?? []) await supabase.storage.from("narrations").remove(Array.from({ length: Math.min(n.clips, 1000) }, (_, clip) => `${n.folder}/${n.id}/${clip}.mp3`));
    void run(
      isOwner ? supabase.from("books").delete().eq("id", item.book_id) : supabase.from("library_entries").delete().eq("book_id", item.book_id).eq("user_id", item.user_id),
      "We couldn't remove that book. Try again.",
    );
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="edit-title">
      <h2 id="edit-title">{confirming ? "Remove this book?" : "Edit book"}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {confirming ? (
        <>
          {isOwner
            ? <p>This deletes <strong>{item.books.title}</strong>, along with your place, highlights, notes and conversations about it. Cards you kept will stay.</p>
            : <p>This takes <strong>{item.books.title}</strong> off your shelves and forgets your place. You can open it again from Ready to read, with your highlights and notes still there.</p>}
          <div className="row">
            <button className="button danger" disabled={busy} onClick={() => void remove()}>Remove book</button>
            <button className="button quiet" disabled={busy} onClick={() => setConfirming(false)}>Keep it</button>
          </div>
        </>
      ) : (
        <form className="stack" onSubmit={save}>
          {isOwner ? (
            <>
              <label>Title<input required maxLength={300} pattern=".*\S.*" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
              <label>Author<input maxLength={300} value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} /></label>
              <label>
                Genre
                <select value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value as ThemeKey })}>
                  {THEME_KEYS.map((key) => <option key={key} value={key}>{THEMES[key].name}</option>)}
                </select>
              </label>
            </>
          ) : (
            <p>This is a ready book, so its details can&apos;t be changed.</p>
          )}
          <div className="row">
            {isOwner && <button className="button" disabled={busy}>Save</button>}
            <button type="button" className="button quiet" onClick={() => dialog.current?.close()}>Close</button>
            <button type="button" className="link danger" onClick={() => setConfirming(true)}>Remove book</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
