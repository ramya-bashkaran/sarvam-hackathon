"use client";
import { useState } from "react";
import { MIN_PASSWORD } from "@/lib/account";

/** A password box with a button to see what was typed. `isNew` asks for a long enough one. */
export function PasswordField({ label = "Password", isNew = false, value, onChange }: { label?: string; isNew?: boolean; value: string; onChange: (value: string) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="password">
      <label>
        {label}
        <input
          type={shown ? "text" : "password"} required minLength={isNew ? MIN_PASSWORD : undefined} maxLength={72} autoComplete={isNew ? "new-password" : "current-password"}
          placeholder={isNew ? `At least ${MIN_PASSWORD} characters` : undefined} value={value} onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <button type="button" className="link" aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>{shown ? "Hide" : "Show"}</button>
    </div>
  );
}
