"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useState, type FormEvent } from "react";
import { ApiError, getProviders, signIn, signUp, startGuest, type Providers } from "@/lib/api";

function GoogleNotice() {
  const params = useSearchParams();
  if (params.get("error") !== "google") return null;
  return (
    <p role="alert" className="error">
      Google sign-in did not work. Try again, or use another option.
    </p>
  );
}

export default function SignInPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [providers, setProviders] = useState<Providers | null>(null);
  const emailId = useId();
  const passwordId = useId();
  const passwordHintId = useId();

  useEffect(() => {
    let cancelled = false;
    getProviders()
      .then((data) => {
        if (!cancelled) setProviders(data);
      })
      .catch(() => {
        // The form still works without the provider list; only Google is hidden.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (mode === "signup" && password.length < 10) {
      setError("Use a password of at least 10 characters.");
      return;
    }
    setBusy(true);
    try {
      await (mode === "signin" ? signIn(email, password) : signUp(email, password));
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  async function guest() {
    setError("");
    setBusy(true);
    try {
      await startGuest();
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <main id="main" className="page narrow">
      <h1>Welcome to Readora</h1>
      <p className="lead">Read. Understand. Remember. Together.</p>

      <div role="group" aria-label="Sign in or create an account" className="segmented">
        <button
          type="button"
          aria-pressed={mode === "signin"}
          onClick={() => setMode("signin")}
        >
          Sign in
        </button>
        <button
          type="button"
          aria-pressed={mode === "signup"}
          onClick={() => setMode("signup")}
        >
          Create account
        </button>
      </div>

      <Suspense fallback={null}>
        <GoogleNotice />
      </Suspense>

      <form onSubmit={submit} noValidate={false}>
        <div className="field">
          <label htmlFor={emailId}>Email</label>
          <input
            id={emailId}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={passwordId}>Password</label>
          <input
            id={passwordId}
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            required
            maxLength={128}
            aria-describedby={mode === "signup" ? passwordHintId : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {mode === "signup" ? (
            <p id={passwordHintId} className="hint">
              At least 10 characters.
            </p>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
        <button type="submit" className="button" disabled={busy}>
          {mode === "signin" ? "Sign in" : "Create account"}
        </button>
      </form>

      <hr />
      <div className="stack">
        {providers?.google ? (
          // A full page navigation: the API redirects on to Google.
          <a className="button secondary" href="/api/auth/google/start">
            Continue with Google
          </a>
        ) : null}
        <button type="button" className="button secondary" onClick={guest} disabled={busy}>
          Continue as guest
        </button>
        <p className="hint">
          As a guest you can look around. If you create an account or sign in on this device
          afterwards, your guest profile comes with you.
        </p>
      </div>
    </main>
  );
}
