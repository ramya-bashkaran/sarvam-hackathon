"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GENRES, type FavouriteGenre } from "@/lib/genres";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

export function ProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [form, setForm] = useState(profile);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const change = (part: Partial<Profile>) => {
    setForm({ ...form, ...part });
    setState("idle");
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setState("saving");
    const { display_name, level, language, daily_minutes, favourite_genres, can_be_followed } = form;
    const { error } = await createClient().from("profiles").upsert({ id: profile.id, display_name: display_name.trim(), level, language, daily_minutes, favourite_genres, can_be_followed });
    setState(error ? "failed" : "saved");
    if (!error) router.refresh();
  }

  return (
    <form className="stack" onSubmit={save}>
      <label>
        Name
        <input required maxLength={40} pattern=".*\S.*" value={form.display_name} onChange={(e) => change({ display_name: e.target.value })} />
      </label>
      <label>
        Reading experience
        <select value={form.level} onChange={(e) => change({ level: e.target.value as Profile["level"] })}>
          <option value="beginner">Getting into reading</option>
          <option value="experienced">I read often</option>
        </select>
      </label>
      <label>
        BookieBee speaks
        <select value={form.language} onChange={(e) => change({ language: e.target.value as Profile["language"] })}>
          <option value="en">English</option>
          <option value="ta" lang="ta">தமிழ்</option>
        </select>
      </label>
      <label>
        Daily reading goal (minutes)
        <input type="number" min={5} max={180} required value={form.daily_minutes || ""} onChange={(e) => change({ daily_minutes: Number(e.target.value) })} />
      </label>
      <fieldset className="chips">
        <legend>Favourite genres</legend>
        {(Object.keys(GENRES) as FavouriteGenre[]).map((genre) => (
          <label key={genre}>
            <input type="checkbox" checked={form.favourite_genres.includes(genre)}
              onChange={(e) => change({ favourite_genres: e.target.checked ? [...form.favourite_genres, genre] : form.favourite_genres.filter((g) => g !== genre) })} />
            {GENRES[genre]}
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={form.can_be_followed} onChange={(e) => change({ can_be_followed: e.target.checked })} />
        People in my groups can follow me and see my XP and streak
      </label>
      <button className="button" disabled={state === "saving"}>{state === "saving" ? "Saving…" : "Save"}</button>
      <p role="status" className={state === "failed" ? "error" : "muted"}>
        {state === "saved" && "Saved."}
        {state === "failed" && "We couldn't save that. Try again."}
      </p>
    </form>
  );
}
