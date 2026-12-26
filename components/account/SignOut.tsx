"use client";
import { useRef } from "react";
import { createClient } from "@/lib/supabase/client";

export function SignOut({ isGuest }: { isGuest: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);

  async function signOut() {
    await createClient().auth.signOut({ scope: "local" });
    // A full page load clears everything this reader had open.
    window.location.replace("/");
  }

  if (!isGuest) return <button className="button quiet" onClick={signOut}>Sign out</button>;
  return (
    <>
      <button className="button quiet" onClick={() => dialog.current?.showModal()}>Leave guest library</button>
      <dialog ref={dialog} aria-labelledby="leave-title">
        <h2 id="leave-title">Leave this library?</h2>
        <p>Without an email, you won&apos;t be able to open these books and notes again.</p>
        <div className="row">
          <button className="button" onClick={() => dialog.current?.close()}>Stay</button>
          <button className="button danger" onClick={signOut}>Leave library</button>
        </div>
      </dialog>
    </>
  );
}
