"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

export function LanguageSetting({ readerId, language }: { readerId: string; language: Profile["language"] }) {
  const router = useRouter();
  const [value, setValue] = useState(language);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  async function change(next: Profile["language"]) {
    setValue(next);
    setState("saving");
    const { error } = await createClient().from("profiles").upsert({ id: readerId, language: next });
    setState(error ? "failed" : "saved");
    if (!error) router.refresh();
  }

  return (
    <div className="stack">
      <label>
        BookieBee speaks
        <span className="muted small">Select your preferred conversation language.</span>
        <select value={value} disabled={state === "saving"} onChange={(e) => change(e.target.value as Profile["language"])}>
          <option value="en">English</option>
          <option value="ta" lang="ta">தமிழ்</option>
        </select>
      </label>
      <p role="status" className={state === "failed" ? "error" : "muted"}>
        {state === "saved" && "Saved."}
        {state === "failed" && "We couldn't save that. Try again."}
      </p>
    </div>
  );
}
