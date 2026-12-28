"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Bee } from "@/components/bee/Bee";
import { authProblem, nextCookie } from "@/lib/account";
import { createClient } from "@/lib/supabase/client";
import { SAMPLE } from "@/lib/tour";
import { GoogleButton } from "./GoogleButton";
import { PasswordField } from "./PasswordField";

interface Props {
  title: string;
  text: string;
  /** Where the reader goes next, such as the group that invited them. */
  next: string;
  google: boolean;
  /** Offers the sample chapter. Not for someone who came for something else, such as a group. */
  sample?: boolean;
  /** Offers to start as a guest. Not for something that needs an account, such as a group. */
  guests?: boolean;
  /** Something that went wrong on the way here, such as an old email link. */
  notice?: string;
}

/** The first screen: log in, sign up, or start as a guest. */
export function AuthScreen({ title, text, next, google, sample = false, guests = true, notice = "" }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(notice);
  const [sent, setSent] = useState(false);
  const signup = mode === "signup";

  function switchTo(to: typeof mode) {
    setMode(to);
    setProblem("");
    setSent(false);
  }

  /** Runs one way of signing in. Only one can run at a time. */
  async function run(job: () => Promise<string | "sent" | "leaving" | null>) {
    setBusy(true);
    setProblem("");
    setSent(false);
    const result = await job().catch(() => authProblem({}));
    if (result === null) {
      router.replace(next);
      router.refresh();
      return;
    }
    if (result === "leaving") return;
    if (result === "sent") setSent(true);
    else setProblem(result);
    setBusy(false);
  }

  const emailRedirectTo = () => {
    document.cookie = nextCookie(next);
    return `${window.location.origin}/auth/confirm`;
  };

  const submit = () => run(async () => {
    const supabase = createClient();
    if (!signup) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return error && authProblem(error);
    }
    const display_name = name.trim();
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name }, emailRedirectTo: emailRedirectTo() } });
    if (error) return authProblem(error);
    if (!data.session) return "sent";
    // The name can wait. If this fails, they are "Reader" until they change it in Profile.
    await supabase.from("profiles").upsert({ id: data.session.user.id, display_name });
    return null;
  });

  const emailLink = () => run(async () => {
    if (!email) return "Enter your email address first.";
    const { error } = await createClient().auth.signInWithOtp({ email, options: { emailRedirectTo: emailRedirectTo(), shouldCreateUser: false } });
    return error ? authProblem(error) : "sent";
  });

  async function beGuest() {
    const { error } = await createClient().auth.signInAnonymously();
    if (!error) return null;
    return error.status === 429 ? "Too many new readers from this network right now. Try again in a while, or sign up." : authProblem(error);
  }
  const guest = () => run(beGuest);

  /** Straight to one chapter of a ready book, with three steps to follow. */
  const trySample = () => run(async () => {
    const problem = await beGuest();
    if (problem) return problem;
    const { bookId: book_id, chapter } = SAMPLE;
    const { error } = await createClient().from("library_entries").insert({ book_id, shelf: "reading", chapter_position: chapter, furthest_chapter: chapter });
    // They are signed in by now, so without the sample they still get a home with the ready books.
    router.replace(error ? next : `/read/${book_id}?chapter=${chapter}&try=1`);
    router.refresh();
    return "leaving";
  });

  return (
    <main className="auth">
      <section className="auth-art">
        <p className="auth-brand">Readora</p>
        <div className="auth-bees" aria-hidden="true">
          <Bee outfit="scifi" size={72} />
          <Bee size={150} />
          <Bee outfit="mystery" size={72} />
        </div>
        <div>
          <h1>{title}</h1>
          <p>{text}</p>
        </div>
        {sample && (
          <div className="auth-try">
            <button type="button" className="button big" disabled={busy} onClick={() => void trySample()}>Try it in a minute</button>
            <p className="small">Hear {SAMPLE.title}, talk about it, and keep one idea. No account needed.</p>
          </div>
        )}
      </section>

      <section className="auth-panel" aria-label="Log in or sign up">
        <div className="tabs" role="group" aria-label="Log in or sign up">
          <button type="button" aria-pressed={!signup} onClick={() => switchTo("login")}>Log in</button>
          <button type="button" aria-pressed={signup} onClick={() => switchTo("signup")}>Sign up</button>
        </div>
        <form className="stack" onSubmit={(event: FormEvent) => { event.preventDefault(); void submit(); }}>
          {signup && <label>Your name<input required maxLength={40} pattern=".*\S.*" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} /></label>}
          <label>Email<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <PasswordField isNew={signup} value={password} onChange={setPassword} />
          {problem && <p className="error" role="alert">{problem}</p>}
          {sent && <p className="notice" role="status">We sent a link to <strong>{email}</strong>. Open it in this browser.</p>}
          <button className="button" disabled={busy}>{signup ? "Create my library" : "Log in"}</button>
          {!signup && <button type="button" className="link" disabled={busy} onClick={() => void emailLink()}>Forgot your password? Email me a link</button>}
        </form>
        {google && <GoogleButton next={next} />}
        {guests && (
          <>
            <p className="auth-or">or</p>
            <button type="button" className="button quiet" disabled={busy} onClick={() => void guest()}>Start reading as a guest</button>
            <p className="muted small">No account needed. You can add one later and keep your books.</p>
          </>
        )}
      </section>
    </main>
  );
}
