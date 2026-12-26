"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { EmailForm } from "./EmailForm";

/** `next` is where a guest goes, such as the group that invited them. */
export function Welcome({ next = "/home" }: { next?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function startAsGuest() {
    setBusy(true);
    setError("");
    const { error } = await createClient().auth.signInAnonymously();
    if (error) {
      setError(error.status === 429 ? "Too many new readers from this network right now. Try again in a while, or use your email." : "We couldn't start a guest library. Check your connection and try again.");
      setBusy(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <div className="stack narrow">
      <button className="button big" onClick={startAsGuest} disabled={busy}>
        {busy ? "Opening your library…" : "Start reading"}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="muted small">No account needed. You can add your email later to keep your library.</p>
      <details>
        <summary>I already have a library</summary>
        <EmailForm purpose="sign-in" />
      </details>
    </div>
  );
}
