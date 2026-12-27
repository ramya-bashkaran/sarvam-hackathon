"use client";
import { useRef, type ReactNode } from "react";
import { noDriveCookie } from "@/lib/account";
import { createClient } from "@/lib/supabase/client";

/** Guests are warned first, because leaving closes their library for good. */
export function SignOut({ isGuest, className = "button quiet", children }: { isGuest: boolean; className?: string; children?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);

  async function signOut() {
    document.cookie = noDriveCookie;
    await createClient().auth.signOut({ scope: "local" });
    // A full page load clears everything this reader had open.
    window.location.replace("/");
  }

  if (!isGuest) return <button type="button" className={className} onClick={signOut}>{children ?? "Sign out"}</button>;
  return (
    <>
      <button type="button" className={className} onClick={() => dialog.current?.showModal()}>{children ?? "Leave guest library"}</button>
      <dialog ref={dialog} aria-label="Leave this library?">
        <h2>Leave this library?</h2>
        <p>Without an email, you won&apos;t be able to open these books and notes again.</p>
        <div className="row">
          <button className="button" onClick={() => dialog.current?.close()}>Stay</button>
          <button className="button danger" onClick={signOut}>Leave library</button>
        </div>
      </dialog>
    </>
  );
}
