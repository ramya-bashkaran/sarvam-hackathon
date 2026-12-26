"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { GoogleButton } from "./GoogleButton";
import { ThemeButton } from "./ThemeButton";

type Mode = "login" | "signup";
type Note = { kind: "error" | "ok"; text: string } | null;

/** Log in or sign up with email and password, with Google, or start as a guest. */
export function AuthScreen({ linkExpired }: { linkExpired: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(
    linkExpired ? { kind: "error", text: "That email link has expired or was opened in a different browser. Log in again, or ask for a new link." } : null,
  );
  const signup = mode === "signup";

  function switchTo(next: Mode) {
    setMode(next);
    setNote(null);
  }

  function enter() {
    router.replace("/home");
    router.refresh();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setNote(null);
    if (signup) {
      if (!name.trim()) return setNote({ kind: "error", text: "Please enter your name." });
      if (password.length < 8) return setNote({ kind: "error", text: "Password must be at least 8 characters." });
      if (password !== confirm) return setNote({ kind: "error", text: "Passwords do not match." });
    }
    setBusy(true);
    const auth = createClient().auth;
    const { data, error } = signup
      ? await auth.signUp({ email, password, options: { data: { display_name: name.trim() }, emailRedirectTo: `${window.location.origin}/auth/confirm` } })
      : await auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setNote({ kind: "error", text: failure(error.code, error.status, signup) });
    } else if (signup && !data.session) {
      setNote({ kind: "ok", text: `We sent a link to ${email}. Open it in this browser to finish.` });
    } else {
      enter();
    }
  }

  /** For a forgotten password: a sign-in link by email. */
  async function emailLink() {
    if (!email) return setNote({ kind: "error", text: "Enter your email address first." });
    setBusy(true);
    const { error } = await createClient().auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/auth/confirm` } });
    setBusy(false);
    setNote(error ? { kind: "error", text: failure(error.code, error.status, false) } : { kind: "ok", text: `We sent a sign-in link to ${email}. Open it in this browser.` });
  }

  async function startAsGuest() {
    setBusy(true);
    setNote(null);
    const { error } = await createClient().auth.signInAnonymously();
    if (error) {
      setNote({ kind: "error", text: error.status === 429 ? "Too many new readers from this network right now. Try again in a while, or use your email." : "We couldn't start a guest library. Check your connection and try again." });
      setBusy(false);
      return;
    }
    enter();
  }

  return (
    <main className="auth">
      <div className="auth-card">
        <section className="auth-art">
          <div className="auth-brand">
            <span className="auth-brand-icon" aria-hidden="true">📖</span>
            <span>Readora</span>
          </div>
          <div className="auth-hero">
            <h1>Every book opens a new little world.</h1>
            <p>Discover stories, collect knowledge, and make reading your favourite adventure.</p>
          </div>
          <div className="auth-books" aria-hidden="true">
            <span className="auth-sparkle s1">✦</span>
            <span className="auth-sparkle s2">✧</span>
            <span className="auth-sparkle s3">✦</span>
            <div className="auth-bee">🐝</div>
            <div className="auth-stack"><i /><i /><i /></div>
          </div>
          <p className="auth-quote">&ldquo;A reader lives a thousand lives before they die.&rdquo;</p>
        </section>

        <section className="auth-panel">
          <ThemeButton />
          <div className="auth-heading">
            <h2>{signup ? "Create your account ✨" : "Welcome back! 👋"}</h2>
            <p>{signup ? "Your reading adventure starts here." : "Your next chapter is waiting for you."}</p>
          </div>

          <div className="auth-tabs" role="group" aria-label="Log in or sign up">
            <button type="button" aria-pressed={!signup} onClick={() => switchTo("login")}>Log in</button>
            <button type="button" aria-pressed={signup} onClick={() => switchTo("signup")}>Sign up</button>
          </div>

          <form onSubmit={submit}>
            {signup && (
              <Field label="Your name" icon="👤">
                <input type="text" required autoComplete="name" placeholder="What should we call you?" value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            )}
            <Field label="Email address" icon="✉">
              <input type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field
              label="Password"
              icon="🔒"
              end={<button type="button" className="auth-eye" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((v) => !v)}>👁</button>}
            >
              <input type={showPassword ? "text" : "password"} required autoComplete={signup ? "new-password" : "current-password"} placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            {signup && (
              <Field label="Confirm password" icon="🔐">
                <input type={showPassword ? "text" : "password"} required autoComplete="new-password" placeholder="Enter password again" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </Field>
            )}
            {!signup && (
              <p className="auth-options">
                <button type="button" className="auth-link" onClick={emailLink} disabled={busy}>Forgot password? Email me a link</button>
              </p>
            )}
            <button className="auth-primary" type="submit" disabled={busy}>
              {busy ? "One moment…" : signup ? "Create my account →" : "Log in to Readora →"}
            </button>
            <p className={`auth-note ${note?.kind ?? ""}`} role={note?.kind === "error" ? "alert" : "status"}>{note?.text}</p>
          </form>

          <div className="auth-divider">OR CONTINUE WITH</div>
          <GoogleButton />

          <p className="auth-switch">
            {signup ? "Already have an account?" : "New to Readora?"}{" "}
            <button type="button" className="auth-link" onClick={() => switchTo(signup ? "login" : "signup")}>{signup ? "Log in" : "Create an account"}</button>
          </p>
          <p className="auth-switch">
            Just looking? <button type="button" className="auth-link" onClick={startAsGuest} disabled={busy}>Continue as a guest</button>
          </p>
        </section>
      </div>
    </main>
  );
}

function Field({ label, icon, end, children }: { label: string; icon: string; end?: ReactNode; children: ReactNode }) {
  return (
    <label className="auth-field">
      <span className="auth-label">{label}</span>
      <span className="auth-input">
        <span aria-hidden="true">{icon}</span>
        {children}
        {end}
      </span>
    </label>
  );
}

function failure(code: string | undefined, status: number | undefined, signup: boolean) {
  if (status === 429) return "Too many tries. Wait a few minutes and try again.";
  if (code === "invalid_credentials") return "That email and password don't match.";
  if (code === "user_already_exists" || code === "email_exists") return "That email already has an account. Log in instead.";
  if (code === "weak_password") return "Choose a stronger password.";
  return signup ? "We couldn't create your account. Check your details and try again." : "We couldn't log you in. Check your details and try again.";
}
