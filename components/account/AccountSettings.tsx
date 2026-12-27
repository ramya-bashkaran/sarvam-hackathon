"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { PasswordField } from "@/components/account/PasswordField";
import { SignOut } from "@/components/account/SignOut";
import { authProblem, nextCookie } from "@/lib/account";
import { createClient } from "@/lib/supabase/client";

interface Props {
  email: string | null;
  isGuest: boolean;
  /** The reader just came in by the reset link, so there is no old password to ask for. */
  viaLink: boolean;
}

/** Password reset, sign out and delete account, for the Account settings card. */
export function AccountSettings({ email, isGuest, viaLink }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [oldPassword, setOldPassword] = useState("");
  const [password, setPassword] = useState("");
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (viaLink && !dialog.current?.open) dialog.current?.showModal();
  }, [viaLink]);

  function open() {
    setOldPassword("");
    setPassword("");
    setForgot(false);
    setProblem("");
    setSaved(false);
    setSent(false);
    dialog.current?.showModal();
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    const supabase = createClient();
    // The old password is checked by signing in with it. A reader who came by the email link has no need.
    const checked = viaLink || !email ? null : (await supabase.auth.signInWithPassword({ email, password: oldPassword })).error;
    if (checked) {
      setProblem(checked.code === "invalid_credentials" ? "That isn't your old password." : authProblem(checked));
      return setBusy(false);
    }
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setProblem(authProblem(error));
    setOldPassword("");
    setPassword("");
    setSaved(true);
  }

  async function sendLink(event: FormEvent) {
    event.preventDefault();
    if (!email) return;
    setBusy(true);
    setProblem("");
    document.cookie = nextCookie("/settings?reset=1");
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm`, shouldCreateUser: false },
    });
    setBusy(false);
    if (error) return setProblem(authProblem(error));
    setSent(true);
  }

  return (
    <div className="stack">
      {isGuest ? (
        <p>You&apos;re reading as a guest. <a href="/profile#account">Add an email and password</a> to open your library anywhere.</p>
      ) : (
        <p>Signed in as <strong>{email}</strong>.</p>
      )}
      <div className="row">
        {!isGuest && <button type="button" className="button" onClick={open}>Reset password</button>}
        <SignOut isGuest={isGuest} />
        {!isGuest && <DeleteAccount />}
      </div>

      <dialog ref={dialog} aria-labelledby="reset-password-title" onClose={() => setForgot(false)}>
        <h2 id="reset-password-title">Reset password</h2>
        {saved ? (
          <>
            <p role="status">Your password is saved.</p>
            <button type="button" className="button" onClick={() => dialog.current?.close()}>Done</button>
          </>
        ) : (
          <>
            <form className="stack" onSubmit={reset}>
              {!viaLink && <PasswordField label="Old password" value={oldPassword} onChange={setOldPassword} />}
              <PasswordField label="New password" isNew value={password} onChange={setPassword} />
              {problem && !forgot && <p className="error" role="alert">{problem}</p>}
              <div className="row">
                <button type="button" className="button quiet" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
                <button className="button" disabled={busy}>{busy && !forgot ? "Saving…" : "Reset password"}</button>
              </div>
            </form>
            {!viaLink && !forgot && <button type="button" className="link" onClick={() => { setForgot(true); setProblem(""); }}>Forgot your old password?</button>}
            {forgot && (
              <form className="stack" onSubmit={sendLink}>
                <label>Email<input type="email" readOnly value={email ?? ""} autoComplete="email" /></label>
                {problem && <p className="error" role="alert">{problem}</p>}
                {sent && <p className="notice" role="status">We sent a link to <strong>{email}</strong>. Open it in this browser, then choose a new password.</p>}
                <button className="button quiet" disabled={busy}>{busy ? "Sending…" : "Email me a reset link"}</button>
              </form>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}
