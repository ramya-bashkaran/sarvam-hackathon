"use client";
import { useState } from "react";
import { MAX_SECONDS } from "@/lib/voice";
import { useRecorder } from "./useRecorder";
import type { Language } from "@/lib/languages";

interface Props {
  language: Language;
  disabled?: boolean;
  /** The chapter being talked about, so its names are heard well. */
  about?: { bookId: string; chapter: number };
  /** Tidies the words into a note, without "um" and false starts. */
  note?: boolean;
  onText: (text: string) => void;
  onBusy?: (busy: boolean) => void;
}

/** Records up to half a minute and hands back the words, so the reader can check them before sending. */
export function SayIt({ language, disabled, about, note = false, onText, onBusy }: Props) {
  const [tidied, setTidied] = useState(false);
  const { state, left, problem, start, stop } = useRecorder({ seconds: MAX_SECONDS, onRecorded: write, onBusy, otherwise: ", or type instead" });

  async function write(audio: Blob, signal: AbortSignal) {
    const form = new FormData();
    form.set("audio", audio, "recording");
    form.set("language", language);
    if (note) form.set("note", "1");
    if (about) {
      form.set("bookId", about.bookId);
      form.set("chapter", String(about.chapter));
    }
    const response = await fetch("/api/listen", { method: "POST", body: form, signal });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.message ?? "We couldn't turn that into text. Try again, or type instead.");
    onText(body.text);
    setTidied(body.tidied === true);
  }

  return (
    <span className="say-it">
      {state === "recording" ? (
        <button type="button" className="button danger" onClick={stop}>Stop ({left})</button>
      ) : (
        <button type="button" className="button quiet" disabled={disabled || state !== "idle"} title="Your recording goes to Sarvam to be turned into text. Readora doesn't keep it."
          onClick={() => { setTidied(false); void start(); }}>
          {state === "working" ? "Writing…" : note ? "Speak it" : "Say it"}
        </button>
      )}
      <span className="sr-only" role="status">{state === "recording" ? "Recording" : state === "working" ? "Turning your words into text" : ""}</span>
      {tidied && <span className="muted small" role="status">Tidied up. Check that it says what you meant.</span>}
      {problem && <span className="error small" role="alert">{problem}</span>}
    </span>
  );
}
