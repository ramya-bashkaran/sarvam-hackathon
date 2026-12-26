"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type State = "idle" | "sending" | "sent" | "taken" | "failed" | "limited";

/** Sends an email link. "keep" attaches the email to a guest's library, and "sign-in" opens an existing one. */
export function EmailForm({ purpose }: { purpose: "keep" | "sign-in" }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>("idle");

  async function send(signIn: boolean) {
    setState("sending");
    const auth = createClient().auth;
    const emailRedirectTo = `${window.location.origin}/auth/confirm`;
    const { error } = signIn
      ? await auth.signInWithOtp({ email, options: { emailRedirectTo } })
      : await auth.updateUser({ email }, { emailRedirectTo });
    if (!error) setState("sent");
    else if (error.code === "email_exists") setState("taken");
    else setState(error.status === 429 ? "limited" : "failed");
  }

  if (state === "sent") {
    return <p className="notice" role="status">We sent a link to <strong>{email}</strong>. Open it in this browser to finish.</p>;
  }
  if (state === "taken") {
    return (
      <div className="notice stack" role="alert">
        <p><strong>{email}</strong> already has a library. You can open that one instead, but the books in this guest library won&apos;t move across.</p>
        <button className="button" onClick={() => send(true)}>Open my other library</button>
        <button className="button quiet" onClick={() => setState("idle")}>Use a different email</button>
      </div>
    );
  }
  return (
    <form className="stack" onSubmit={(event) => { event.preventDefault(); void send(purpose === "sign-in"); }}>
      <label>
        Email
        <input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <button className="button" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Email me a link"}</button>
      {state === "failed" && <p className="error" role="alert">We couldn&apos;t send the link. Check the address and try again.</p>}
      {state === "limited" && <p className="error" role="alert">Too many links were requested. Wait a few minutes and try again.</p>}
    </form>
  );
}
