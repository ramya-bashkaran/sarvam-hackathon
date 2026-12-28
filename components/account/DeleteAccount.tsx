"use client";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** The reader's own saved items in this browser. The light or dark choice belongs to the device, so it stays. */
const READER_KEYS = ["readora-reader", "readora-seen-notices"];

/** Asks first, because deleting an account cannot be undone. */
export function DeleteAccount() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/account/delete", { method: "DELETE" });
      if (!response.ok) throw new Error("The account was not deleted.");
    } catch {
      setError("We couldn't delete your account. Try again.");
      setBusy(false);
      return;
    }
    // The server has cleared the cookies. This clears what the browser still holds.
    await createClient().auth.signOut({ scope: "local" }).catch(() => undefined);
    try {
      READER_KEYS.forEach((key) => localStorage.removeItem(key));
      sessionStorage.clear();
    } catch {} // Private browsing can block storage. There is nothing to clear then.
    // A full page load clears everything this reader had open.
    window.location.replace("/");
  }

  return (
    <>
      <button type="button" className="button danger" onClick={() => dialog.current?.showModal()}>Delete account</button>
      <dialog ref={dialog} aria-label="Delete your account?" onCancel={(event) => busy && event.preventDefault()}>
        <h2>Delete your account?</h2>
        <p>This removes your books, reading progress, highlights, notes, chats, avatar, copied voice and personal details for good. You can&apos;t undo it.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button type="button" className="button" disabled={busy} onClick={() => dialog.current?.close()}>Keep my account</button>
          <button type="button" className="button danger" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete account"}</button>
        </div>
      </dialog>
    </>
  );
}
