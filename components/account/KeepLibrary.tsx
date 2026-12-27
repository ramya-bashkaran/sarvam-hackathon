"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authProblem, nextCookie } from "@/lib/account";
import { createClient } from "@/lib/supabase/client";
import { GoogleButton } from "./GoogleButton";
import { PasswordField } from "./PasswordField";

/** Turns a guest into a reader with an account. It is the same reader, so their books, notes and cards stay. */
export function KeepLibrary({ google }: { google: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "taken">("idle");
  const [problem, setProblem] = useState("");

  async function keep(event: FormEvent) {
    event.preventDefault();
    setState("busy");
    setProblem("");
    const { auth } = createClient();
    document.cookie = nextCookie("/profile");
    // The email goes first: Supabase gives no password to a reader without one.
    const { data, error } = await auth.updateUser({ email }, { emailRedirectTo: `${window.location.origin}/auth/confirm` });
    if (error?.code === "email_exists") return setState("taken");
    if (!error && !data.user.email) return setState("sent");
    const failed = error ?? (await auth.updateUser({ password })).error;
    if (failed) {
      setProblem(authProblem(failed));
      return setState("idle");
    }
    await auth.refreshSession(); // The old token still says "guest".
    router.refresh();
  }

  async function openOther() {
    setState("busy");
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    if (error) {
      setProblem(authProblem(error));
      return setState("taken");
    }
    router.replace("/home");
    router.refresh();
  }

  if (state === "sent") return <p className="notice" role="status">We sent a link to <strong>{email}</strong>. Open it in this browser, then choose a password here.</p>;
  if (state === "taken") {
    return (
      <div className="notice stack" role="alert">
        <p><strong>{email}</strong> already has a library. You can open that one instead, but the books in this guest library won&apos;t move across.</p>
        {problem && <p className="error">{problem}</p>}
        <button className="button" onClick={() => void openOther()}>Open my other library</button>
        <button className="button quiet" onClick={() => { setProblem(""); setState("idle"); }}>Change the email or password</button>
      </div>
    );
  }
  return (
    <>
      <form className="stack" onSubmit={keep}>
        <label>Email<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <PasswordField isNew value={password} onChange={setPassword} />
        {problem && <p className="error" role="alert">{problem}</p>}
        <button className="button" disabled={state === "busy"}>{state === "busy" ? "Saving…" : "Keep my library"}</button>
      </form>
      {google && <GoogleButton next="/profile" keep />}
    </>
  );
}
