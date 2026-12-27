"use client";
import { useState } from "react";
import { authProblem, nextCookie } from "@/lib/account";
import { createClient } from "@/lib/supabase/client";

/** Opens Google's own page, which comes back to /auth/confirm. `keep` adds Google to a guest's library, so their books stay. */
export function GoogleButton({ next, keep = false }: { next: string; keep?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function open() {
    setBusy(true);
    setProblem("");
    document.cookie = nextCookie(next);
    const auth = createClient().auth;
    const request = { provider: "google" as const, options: { redirectTo: `${window.location.origin}/auth/confirm`, skipBrowserRedirect: true } };
    const { data, error } = keep ? await auth.linkIdentity(request) : await auth.signInWithOAuth(request);
    if (error || !data.url) {
      setProblem(authProblem(error ?? {}));
      setBusy(false);
      return;
    }
    // Google refuses to open inside the phone view, so the whole window goes there.
    (window.top ?? window).location.assign(data.url);
  }

  return (
    <>
      <button className="button quiet google" type="button" onClick={open} disabled={busy}>
        <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
          <path fill="#4285f4" d="M45 24.500c0-1.6-.1-3.1-.4-4.500H24v8.500h11.800a10 10 0 0 1-4.4 6.600v5.500h7.100C42.7 36.8 45 31.2 45 24.500Z" />
          <path fill="#34a853" d="M24 46c5.9 0 10.9-2 14.5-5.300l-7.1-5.500a13.2 13.2 0 0 1-19.6-6.900H4.500V34A22 22 0 0 0 24 46Z" />
          <path fill="#fbbc05" d="M11.8 28.300a13.2 13.2 0 0 1 0-8.500v-5.700H4.500a22 22 0 0 0 0 19.800Z" />
          <path fill="#ea4335" d="M24 10.700c3.2 0 6.1 1.1 8.4 3.300l6.3-6.300A22 22 0 0 0 4.5 14.100l7.3 5.700A13.1 13.1 0 0 1 24 10.700Z" />
        </svg>
        {busy ? "Opening Google…" : "Continue with Google"}
      </button>
      {problem && <p className="error" role="alert">{problem}</p>}
    </>
  );
}
