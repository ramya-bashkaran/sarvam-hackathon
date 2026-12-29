"use client";
import { ABOUT, LANGUAGES, UNCHECKED, type Language } from "@/lib/languages";

interface Props {
  value: Language;
  onChange: (language: Language) => void;
  disabled?: boolean;
  /** Fewer languages, where not all of them work yet. */
  only?: readonly Language[];
}

/** The languages as a list to choose from. Put it inside a label. */
export function LanguageOptions({ value, onChange, disabled, only = LANGUAGES }: Props) {
  return (
    <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as Language)}>
      {only.map((l) => (
        <option key={l} value={l} lang={l}>{l === "en" ? "English" : `${ABOUT[l].own} (${ABOUT[l].name})`}{UNCHECKED.includes(l) ? " · New" : ""}</option>
      ))}
    </select>
  );
}

/** The languages as buttons beside each other. */
export function LanguageTabs({ value, onChange, disabled, only = LANGUAGES, label }: Props & { label: string }) {
  return (
    <div className="tabs languages" role="group" aria-label={label}>
      {only.map((l) => (
        <button key={l} type="button" aria-pressed={value === l} disabled={disabled} onClick={() => onChange(l)} title={UNCHECKED.includes(l) ? `${ABOUT[l].name}, new` : ABOUT[l].name}>
          <span lang={l}>{ABOUT[l].own}</span>{UNCHECKED.includes(l) && <small className="new">New</small>}
        </button>
      ))}
    </div>
  );
}
