"use client";
import { useState } from "react";
import { SayIt } from "@/components/voice/SayIt";
import { MAX_FIELD, MAX_NAME, type CardFields } from "@/lib/cards/types";
import type { Language } from "@/lib/languages";

const FIELDS: { key: keyof CardFields; label: string; hint: string; rows: number }[] = [
  { key: "name", label: "Name", hint: "A few words you'll remember", rows: 1 },
  { key: "idea", label: "The idea", hint: "In your own words", rows: 3 },
  { key: "use_when", label: "Use it when", hint: "What kind of situation does it help with?", rows: 2 },
  { key: "fails_when", label: "It doesn't work when", hint: "Leave this empty if nothing fits", rows: 2 },
  { key: "my_example", label: "My example", hint: "When have you seen this in your own life?", rows: 2 },
  { key: "next_step", label: "What I will do", hint: "What's one small thing you'll try?", rows: 2 },
];

interface Props {
  initial: CardFields;
  language: Language;
  saveLabel: string;
  /** Asks for the reader's own example when the talk didn't bring one up. */
  askExample?: boolean;
  /** Returns a message when it fails. */
  onSave: (fields: CardFields) => Promise<string | null>;
  /** Shown between the fields and the buttons. */
  children?: React.ReactNode;
  actions?: React.ReactNode;
}

export function CardFieldsForm({ initial, language, saveLabel, askExample = false, onSave, children, actions }: Props) {
  const [fields, setFields] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const failed = await onSave(fields);
    setBusy(false);
    if (failed) setError(failed);
  }

  return (
    <form className="stack card-form" onSubmit={(event) => void submit(event)}>
      {FIELDS.map(({ key, label, hint, rows }) => {
        const shared = {
          value: fields[key], placeholder: hint, lang: language,
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFields((now) => ({ ...now, [key]: e.target.value })),
        };
        const own = key === "my_example" || key === "next_step";
        const box = (
          <label key={key}>
            {label}
            {rows === 1 ? <input required maxLength={MAX_NAME} {...shared} /> : <textarea required={key === "idea"} maxLength={MAX_FIELD} rows={rows} {...shared} />}
          </label>
        );
        if (!own) return box;
        return (
          <div key={key} className="card-own">
            {askExample && key === "my_example" && !initial.my_example && <p className="notice small">One thing is missing: a moment from your own life. It makes the idea much easier to remember.</p>}
            {box}
            <SayIt language={language} disabled={busy} onText={(text) => setFields((now) => ({ ...now, [key]: `${now[key]} ${text}`.trim().slice(0, MAX_FIELD) }))} />
          </div>
        );
      })}
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row spread">
        <button className="button" disabled={busy || !fields.name.trim() || !fields.idea.trim()}>{busy ? "Saving…" : saveLabel}</button>
        {actions}
      </div>
    </form>
  );
}
