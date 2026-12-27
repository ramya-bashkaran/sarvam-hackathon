"use client";
import { useState, type FormEvent } from "react";
import { authProblem } from "@/lib/account";
import { createClient } from "@/lib/supabase/client";
import { PasswordField } from "./PasswordField";

/** Sets or changes a password, for a reader who came in by email link or Google. */
export function NewPassword() {
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const [problem, setProblem] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    setState("busy");
    setProblem("");
    const { error } = await createClient().auth.updateUser({ password });
    if (error) setProblem(authProblem(error));
    else setPassword("");
    setState(error ? "idle" : "saved");
  }

  return (
    <details>
      <summary>Set a new password</summary>
      <form className="stack" onSubmit={save}>
        <PasswordField label="New password" isNew value={password} onChange={(value) => { setPassword(value); setState("idle"); }} />
        <button className="button" disabled={state === "busy"}>Save password</button>
        {problem && <p className="error" role="alert">{problem}</p>}
        {state === "saved" && <p role="status">Password saved.</p>}
      </form>
    </details>
  );
}
