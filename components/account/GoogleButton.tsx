"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Opens Google's sign-in page. It comes back to /auth/confirm, which finishes the session. */
export function GoogleButton() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn() {
    setBusy(true);
    setFailed(false);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/confirm` },
    });
    if (error) {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <>
      <button className="auth-google" type="button" onClick={signIn} disabled={busy}>
        <span className="auth-google-logo" aria-hidden="true">G</span>
        {busy ? "Opening Google…" : "Continue with Google"}
      </button>
      {failed && <p className="auth-note error" role="alert">We couldn&apos;t reach Google. Try again.</p>}
    </>
  );
}
