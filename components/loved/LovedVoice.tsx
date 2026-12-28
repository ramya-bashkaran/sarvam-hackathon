"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useSettings } from "@/components/reader/useSettings";
import { useRecorder } from "@/components/voice/useRecorder";
import { passage, type SpokenIn } from "@/lib/loved/consent";
import { MAX_SECONDS } from "@/lib/voice";
import { recordingToWav } from "@/lib/wav";

interface Props {
  voice: { name: string } | null;
  isGuest: boolean;
  language: SpokenIn;
}

/** The passage takes longer than this to read, so a shorter recording isn't worth sending. */
const SHORTEST = 6;

/** Records an adult who agrees, copies their voice, and lets the reader delete it. */
export function LovedVoice({ voice, isGuest, language: first }: Props) {
  const router = useRouter();
  const { settings, change } = useSettings();
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<SpokenIn>(first);
  const [agreed, setAgreed] = useState(false);
  const [words, setWords] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { state, left, problem, setProblem, start, stop } = useRecorder({ seconds: MAX_SECONDS, onRecorded: send, sound: { echoCancellation: false, noiseSuppression: false } });

  async function newWords(spokenIn: SpokenIn) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/voices/words", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: spokenIn }) });
      const body = await response.json().catch(() => null);
      if (response.ok) setWords(body.words);
      else setError(body?.message ?? "We couldn't get ready to record. Try again.");
    } catch {
      setError("We couldn't reach Readora. Check your connection and try again.");
    }
    setBusy(false);
  }

  async function send(audio: Blob, signal: AbortSignal) {
    const { wav, seconds } = await recordingToWav(audio).catch(() => { throw new Error("This browser couldn't read the recording. Try another browser."); });
    if (seconds < SHORTEST) throw new Error("That was too short. Read the whole passage.");
    const form = new FormData();
    form.set("audio", wav, "voice.wav");
    form.set("language", language);
    form.set("name", name.trim());
    const response = await fetch("/api/voices", { method: "POST", body: form, signal });
    const body = await response.json().catch(() => null);
    if (response.ok) {
      change({ loved: true });
      setWords(null);
      return router.refresh();
    }
    // The words work only once, so the next try needs new ones.
    await newWords(language);
    throw new Error(body?.message ?? "We couldn't copy the voice. Try again.");
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/voices", { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.message);
      dialog.current?.close();
      change({ loved: false });
      router.refresh();
    } catch (failure) {
      setError((!(failure instanceof TypeError) && (failure as Error).message) || "We couldn't delete the voice. Try again.");
    }
    setBusy(false);
  }

  if (voice) {
    return (
      <div className="stack">
        <div className="settings-row first">
          <div>
            <h3 id="loved-label">Read to me as {voice.name}</h3>
            <p className="muted small">Only you can hear this voice. You can also switch while a book is read aloud.</p>
          </div>
          <button type="button" role="switch" className="switch" aria-checked={settings.loved} aria-labelledby="loved-label" onClick={() => change({ loved: !settings.loved })} />
        </div>
        <div className="row"><button type="button" className="button danger" onClick={() => dialog.current?.showModal()}>Delete this voice</button></div>
        <dialog ref={dialog} aria-label="Delete this voice?" onCancel={(event) => busy && event.preventDefault()}>
          <h2>Delete this voice?</h2>
          <p>The voice is deleted here and at Sarvam, with every chapter it has read. The storyteller will read to you instead.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row">
            <button type="button" className="button" disabled={busy} onClick={() => dialog.current?.close()}>Keep it</button>
            <button type="button" className="button danger" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete voice"}</button>
          </div>
        </dialog>
      </div>
    );
  }

  const intro = <p>Sit with a grown-up you love, such as a parent or grandparent. They read one short passage aloud, and then your books can be read to you in their voice.</p>;
  if (isGuest) {
    return (
      <div className="stack">
        {intro}
        <p className="muted">Add an email or Google to your library first. A guest who leaves can&apos;t come back to delete the voice.</p>
      </div>
    );
  }

  if (!words) {
    return (
      <form className="stack" onSubmit={(event) => { event.preventDefault(); void newWords(language); }}>
        {intro}
        <label>Whose voice is it?<input required maxLength={40} placeholder="Amma" value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>
          They will read in
          <select value={language} onChange={(event) => setLanguage(event.target.value as SpokenIn)}><option value="en">English</option><option value="ta">Tamil</option></select>
        </label>
        <label className="check"><input type="checkbox" required checked={agreed} onChange={(event) => setAgreed(event.target.checked)} /> They are 18 or older, they are here with me, and they want to do this</label>
        <p className="muted small">The recording goes to Sarvam, which keeps a copy of the voice until you delete it. Readora doesn&apos;t keep the recording. Only you can hear the voice, and only when a book is read aloud.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row"><button className="button" disabled={busy || !name.trim() || !agreed}>{busy ? "Getting ready…" : "Show the passage"}</button></div>
      </form>
    );
  }

  return (
    <div className="stack">
      <p>Ask {name.trim()} to read this aloud, slowly and warmly, as if telling you a story.</p>
      <blockquote className="voice-passage" lang={language}>{passage(language, words)}</blockquote>
      {(problem || error) && <p className="error" role="alert">{problem || error}</p>}
      <div className="row">
        {state === "recording"
          ? <button type="button" className="button danger" onClick={stop}>Stop ({left})</button>
          : <button type="button" className="button" disabled={busy || state !== "idle"} onClick={() => { setError(""); void start(); }}>{state === "working" ? "Copying the voice…" : "Record"}</button>}
        {state === "idle" && <button type="button" className="button quiet" disabled={busy} onClick={() => { setWords(null); setProblem(""); setError(""); }}>Back</button>}
      </div>
      <p className="muted small" role="status">{state === "recording" ? "Recording. Press Stop when they finish." : state === "working" ? "This can take up to a minute. Keep this page open." : "The last four words change every time, so nobody can use an old recording."}</p>
    </div>
  );
}
