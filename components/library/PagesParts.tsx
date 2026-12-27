"use client";
import { useState } from "react";

const KEPT = "go to Sarvam AI, which may keep them for up to 45 days.";
export const PAGES_NOTICE = `Pictures of these pages ${KEPT} Your file isn't sent or saved.`;
export const PHOTOS_NOTICE = `Your photos ${KEPT} Readora saves only the text.`;

export function LanguageChoice({ value, onChange }: { value: "en" | "ta"; onChange: (language: "en" | "ta") => void }) {
  return (
    <label>
      Language of the pages
      <select value={value} onChange={(e) => onChange(e.target.value as "en" | "ta")}>
        <option value="en">English</option>
        <option value="ta" lang="ta">தமிழ் (Tamil)</option>
      </select>
    </label>
  );
}

export function PagesProgress({ done, total, onCancel }: { done: number; total: number; onCancel: () => void }) {
  return (
    <div className="stack tight" role="status">
      <p><strong>Sarvam is reading your pages.</strong> {done} of {total} done.</p>
      <progress max={total} value={done} aria-label="Pages read" />
      <button type="button" className="link" onClick={onCancel}>Stop</button>
    </div>
  );
}

interface RangeProps {
  count: number;
  left: number;
  language: "en" | "ta";
  onRead: (numbers: number[], language: "en" | "ta") => void;
}

/** Chooses which pages of a PDF to read, within what's left today. */
export function PageRange({ count, left, language: usual, onRead }: RangeProps) {
  const [from, setFrom] = useState("1");
  const [to, setTo] = useState(String(Math.min(count, left, 10) || 1));
  const [language, setLanguage] = useState(usual);
  const [first, last] = [Number(from), Number(to)];
  const chosen = last - first + 1;
  const valid = Number.isInteger(first) && Number.isInteger(last) && first >= 1 && last <= count && chosen >= 1;
  if (left === 0) return <p className="notice">Sarvam has read all the pages it can today. Come back tomorrow for more.</p>;
  const field = { type: "number", inputMode: "numeric", min: 1, max: count, required: true } as const;
  return (
    <div className="stack">
      <div className="pair">
        <label>From page<input {...field} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To page<input {...field} value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <LanguageChoice value={language} onChange={setLanguage} />
      <p className="muted small">You can have {left} {left === 1 ? "page" : "pages"} read today. This file has {count}. {PAGES_NOTICE}</p>
      {valid && chosen > left && <p className="error" role="alert">That&apos;s {chosen} pages. Choose {left} or fewer.</p>}
      <div className="row">
        <button type="button" className="button" disabled={!valid || chosen > left} onClick={() => onRead(Array.from({ length: chosen }, (_, i) => first + i), language)}>
          {valid ? `Read ${chosen} ${chosen === 1 ? "page" : "pages"}` : "Read pages"}
        </button>
      </div>
    </div>
  );
}
