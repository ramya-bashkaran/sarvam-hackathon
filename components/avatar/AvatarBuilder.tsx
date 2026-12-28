"use client";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import { toTraits, TRAIT_KEYS, TRAITS, type Trait, type Traits } from "@/lib/avatar/traits";
import { createClient } from "@/lib/supabase/client";
import { Avatar } from "./Avatar";

const words = (option: string) => option.charAt(0).toUpperCase() + option.slice(1).replace("-", " ");

const BURST = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const reach = 90 + (i % 3) * 30;
  return { x: `${Math.round(Math.cos(angle) * reach)}px`, y: `${Math.round(Math.sin(angle) * reach)}px`, symbol: ["✦", "✧"][i % 2] };
});

/** Draws the reader. They can describe themselves for a first version, then change every part. `onSaved` runs once the avatar is saved. */
export function AvatarBuilder({ readerId, saved, onSaved }: { readerId: string; saved: unknown; onSaved?: () => void }) {
  const router = useRouter();
  const [traits, setTraits] = useState(() => toTraits(saved));
  // Each change bumps this, which replays the bee's fly-in and the avatar's pop.
  const [tick, setTick] = useState(0);
  const [celebrate, setCelebrate] = useState(false);
  // Bumped to replay the sparkle burst on the stage.
  const [burst, setBurst] = useState(0);
  const update = (next: Traits | ((now: Traits) => Traits)) => {
    setTraits(next);
    setTick((n) => n + 1);
    setCelebrate(false);
  };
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
        update((now) => toTraits(body, now));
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
    setCelebrate(true);
    setBurst((n) => n + 1);
    router.refresh();
    onSaved?.();
  }

  function surprise() {
    update(toTraits(Object.fromEntries(TRAIT_KEYS.map((key) => {
      const options = TRAITS[key].options;
      return [key, options[Math.floor(Math.random() * options.length)]];
    }))));
    setMessage("");
    setBurst((n) => n + 1);
  }

  return (
    <div className="av">
      <div className="av-intro">
        <span className="av-chip">✦ LET&apos;S MAKE IT PERSONAL</span>
        <h2>Create your reading buddy</h2>
        <p>Describe yourself or pick each part, and make it uniquely yours.</p>
      </div>
      <div className="av-workspace">
        <section className="av-card av-preview" aria-label="Preview">
          <div className="av-head"><span><Glyph name="sparkle" size={18} /> Your avatar</span><span className="av-live">● LIVE PREVIEW</span></div>
          <div className="av-stage">
            <div key={`bee-${tick}`} className="av-bee"><Bee size={64} action={celebrate ? "hearts" : "flutter"} /></div>
            <div key={`pop-${tick}`} className="av-pop"><div className="av-float"><Avatar traits={traits} size={200} label="Your avatar" /></div></div>
            {burst > 0 && (
              <div key={`burst-${burst}`} className="av-burst" aria-hidden="true">
                {BURST.map(({ x, y, symbol }, i) => <span key={i} style={{ "--x": x, "--y": y } as CSSProperties}>{symbol}</span>)}
              </div>
            )}
          </div>
          <form className="stack tight" onSubmit={suggest}>
            <label>
              Describe yourself (optional)
              <textarea rows={2} minLength={3} maxLength={300} required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Long black hair, round glasses and a yellow top" />
            </label>
            <button className="av-soft" disabled={busy !== null}>{busy === "suggesting" ? "Drawing…" : "Suggest an avatar"}</button>
            <p className="muted small">Sarvam AI turns your words into choices. Readora doesn&apos;t save the description.</p>
          </form>
        </section>
        <section className="av-card" aria-label="Customise">
          <h3 className="av-title">1. Choose a part</h3>
          <div className="av-tabs" role="group" aria-label="Part to change">
            {TRAIT_KEYS.map((key) => <button key={key} type="button" aria-pressed={trait === key} onClick={() => setTrait(key)}>{TRAITS[key].name}</button>)}
          </div>
          <h3 className="av-title">2. Pick a look</h3>
          <fieldset key={trait} className="looks av-options">
            <legend className="sr-only">{TRAITS[trait].name}</legend>
            {TRAITS[trait].options.map((option, index) => (
              <label key={option} style={{ "--i": index } as CSSProperties}>
                <input type="radio" name="avatar" value={option} checked={traits[trait] === option} onChange={() => { update(toTraits({ [trait]: option }, traits)); setMessage(""); }} />
                <Avatar traits={{ ...traits, [trait]: option }} size={56} />
                {words(option)}
              </label>
            ))}
          </fieldset>
          <div className="av-actions">
            <button type="button" className="av-soft" disabled={busy !== null} onClick={surprise}><Glyph name="dice" size={18} /> Surprise me</button>
            <button type="button" className="av-save" disabled={busy !== null} onClick={() => void save()}>{busy === "saving" ? "Saving…" : "Save avatar →"}</button>
          </div>
          <p role="status" className="muted">{message}</p>
          {problem && <p className="error" role="alert">{problem}</p>}
        </section>
      </div>
    </div>
  );
}
