"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toTraits, TRAIT_KEYS, TRAITS, type Trait } from "@/lib/avatar/traits";
import { createClient } from "@/lib/supabase/client";
import { Avatar } from "./Avatar";

const words = (option: string) => option.charAt(0).toUpperCase() + option.slice(1).replace("-", " ");

/** Draws the reader. They can describe themselves for a first version, then change every part. */
export function AvatarBuilder({ readerId, saved }: { readerId: string; saved: unknown }) {
  const router = useRouter();
  const [traits, setTraits] = useState(() => toTraits(saved));
  const [trait, setTrait] = useState<Trait>("hair_style");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState<"suggesting" | "saving" | null>(null);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");

  const start = (what: "suggesting" | "saving") => {
    setBusy(what);
    setMessage("");
    setProblem("");
  };

  async function suggest(event: React.FormEvent) {
    event.preventDefault();
    start("suggesting");
    try {
      const response = await fetch("/api/avatar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description }) });
      const body = await response.json().catch(() => null);
      if (!response.ok) setProblem(body?.message ?? "We couldn't get a suggestion. You can still choose each part.");
      else if (!body || !Object.keys(body).length) setMessage("We didn't find anything to draw in that. Try mentioning hair, glasses or colours.");
      else {
        // Parts they didn't mention stay as they are.
        setTraits((now) => toTraits(body, now));
        setMessage("Here's a suggestion. Change anything you like, then save.");
      }
    } catch {
      setProblem("We couldn't reach Readora. Check your connection and try again.");
    }
    setBusy(null);
  }

  async function save() {
    start("saving");
    const { error } = await createClient().from("profiles").upsert({ id: readerId, avatar: traits });
    setBusy(null);
    if (error) return setProblem("We couldn't save your avatar. Try again.");
    setMessage("Avatar saved.");
    router.refresh();
  }

  return (
    <div className="stack">
      <div className="preview-avatar"><Avatar traits={traits} label="Your avatar" /></div>
      <form className="stack tight" onSubmit={suggest}>
        <label>
          Describe yourself (optional)
          <textarea rows={2} minLength={3} maxLength={300} required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Long black hair, round glasses and a yellow top" />
        </label>
        <button className="button quiet" disabled={busy !== null}>{busy === "suggesting" ? "Drawing…" : "Suggest an avatar"}</button>
        <p className="muted small">Sarvam AI turns your words into choices. Readora doesn&apos;t save the description.</p>
      </form>
      <label>
        Part to change
        <select value={trait} onChange={(e) => setTrait(e.target.value as Trait)}>
          {TRAIT_KEYS.map((key) => <option key={key} value={key}>{TRAITS[key].name}</option>)}
        </select>
      </label>
      <fieldset className="looks">
        <legend>{TRAITS[trait].name}</legend>
        {TRAITS[trait].options.map((option) => (
          <label key={option}>
            <input type="radio" name="avatar" value={option} checked={traits[trait] === option} onChange={() => { setTraits(toTraits({ [trait]: option }, traits)); setMessage(""); }} />
            <Avatar traits={{ ...traits, [trait]: option }} size={56} />
            {words(option)}
          </label>
        ))}
      </fieldset>
      <button className="button" disabled={busy !== null} onClick={() => void save()}>{busy === "saving" ? "Saving…" : "Save avatar"}</button>
      <p role="status" className="muted">{message}</p>
      {problem && <p className="error" role="alert">{problem}</p>}
    </div>
  );
}
