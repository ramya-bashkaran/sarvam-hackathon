"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "@/components/account/SettingsSection";
import { useSettings } from "@/components/reader/useSettings";
import { useRecorder } from "@/components/voice/useRecorder";
import { passage, type SpokenIn } from "@/lib/loved/consent";
import { MAX_SECONDS } from "@/lib/voice";
import { recordingToWav } from "@/lib/wav";

/** A reader may keep this many copied voices. */
const MOST_VOICES = 3;

interface Props {
  voices: { id: string; name: string }[];
  isGuest: boolean;
  language: SpokenIn;
}

/** The passage takes longer than this to read, so a shorter recording isn't worth sending. */
const SHORTEST = 6;

const GLYPHS = {
  mic: "M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm-6-3a6 6 0 0 0 12 0m-6 6v4",
  stop: "M7 7h10v10H7Z",
  lock: "M6 11h12v9H6Zm3 0V8a3 3 0 0 1 6 0v3",
  book: "M5 4h13v15H7a2 2 0 0 0-2 2ZM5 4v17",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z",
  sparkles: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z",
  users: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9a6 6 0 0 1 12 0m1-9a3 3 0 1 0 0-6m2 15a6 6 0 0 0-3-5",
  trash: "M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3",
};

const STEPS = [
  { icon: GLYPHS.users, title: "1. Choose a voice", text: "Invite someone you trust to take part." },
  { icon: GLYPHS.mic, title: "2. Record a passage", text: "They read the passage aloud, naturally." },
  { icon: GLYPHS.sparkles, title: "3. Create the voice", text: "Sarvam makes a copy of the voice for you." },
  { icon: GLYPHS.book, title: "4. Listen to books", text: "Choose this voice when a book is read aloud." },
];

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

/** Records an adult who agrees, copies their voice, and lets the reader choose it or delete it. */
export function LovedVoice({ voices, isGuest, language: first }: Props) {
  const router = useRouter();
  const { settings, change } = useSettings();
  const dialog = useRef<HTMLDialogElement>(null);
  const [doomed, setDoomed] = useState<{ id: string; name: string } | null>(null);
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
      change({ loved: body.voice.id });
      setName("");
      setAgreed(false);
      setWords(null);
      return router.refresh();
    }
    // The words work only once, so the next try needs new ones.
    await newWords(language);
    throw new Error(body?.message ?? "We couldn't copy the voice. Try again.");
  }

  async function remove(id: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/voices?id=${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.message);
      dialog.current?.close();
      if (settings.loved === id) change({ loved: "" });
      router.refresh();
    } catch (failure) {
      setError((!(failure instanceof TypeError) && (failure as Error).message) || "We couldn't delete the voice. Try again.");
    }
    setBusy(false);
  }

  const pick = (spokenIn: SpokenIn) => {
    // The four words are read in one language, so another language needs new ones.
    setLanguage(spokenIn);
    setWords(null);
    setProblem("");
  };

  const header = (
    <>
      <header>
        <p className="lv-eyebrow">A personal reading experience</p>
        <h2 className="lv-title">A voice you love <Icon d={GLYPHS.heart} size={26} /></h2>
        <p className="lv-subtitle">Hear your books in the voice of someone close to you. Bring the warmth of a familiar voice into every reading adventure.</p>
      </header>
      <section className="lv-hero">
        <div>
          <p className="lv-eyebrow">Your books, their voice</p>
          <h3>Make every story feel closer.</h3>
          <p>Imagine your favourite person reading your favourite book to you. Save a voice and switch to it whenever you listen to a book.</p>
        </div>
        <div className="lv-art"><Icon d={GLYPHS.mic} size={52} /></div>
      </section>
    </>
  );

  if (isGuest) {
    return (
      <div className="loved">
        {header}
        <section className="lv-card">
          <h3>Add someone special</h3>
          <p className="lv-desc">Sit with a grown-up you love, such as a parent or grandparent. They read one short passage aloud, and then your books can be read to you in their voice.</p>
          <p className="lv-desc">Add an email or Google to your library first. A guest who leaves can&apos;t come back to delete the voice.</p>
        </section>
      </div>
    );
  }

  const full = voices.length >= MOST_VOICES;
  const recording = state === "recording";
  const ready = !!words && state === "idle";
  const [title, sub] = recording ? ["Recording in progress…", "Ask them to read the passage aloud."]
    : state === "working" ? ["Copying the voice…", "This can take up to a minute. Keep this page open."]
    : words ? ["Ready when you are", "Tap the microphone to begin recording."]
    : ["Show the passage first", "Add a name, confirm they agree, and show the passage to begin."];

  return (
    <div className="loved">
      {header}

      <section className="lv-card">
        <h3>Your saved voices</h3>
        <p className="lv-desc">Only you can hear these voices. Turn one on to have your books read in it, and the others turn off. You can save up to {MOST_VOICES} voices.</p>
        {voices.length === 0 && <div className="lv-empty">No saved voices yet. Add a voice from someone close to you.</div>}
        {voices.map((voice) => (
          <div key={voice.id} className="lv-saved" data-on={settings.loved === voice.id || undefined}>
            <span className="lv-avatar"><Icon d={GLYPHS.mic} size={22} /></span>
            <div className="lv-who">
              <strong id={`loved-${voice.id}`}>{voice.name}</strong>
              <small>{settings.loved === voice.id ? "Reading to you now" : "Turn on to hear books in this voice"}</small>
            </div>
            <button type="button" role="switch" className="switch" aria-checked={settings.loved === voice.id} aria-labelledby={`loved-${voice.id}`} onClick={() => change({ loved: settings.loved === voice.id ? "" : voice.id })} />
            <button type="button" className="lv-delete" aria-label={`Delete ${voice.name}`} onClick={() => { setError(""); setDoomed(voice); dialog.current?.showModal(); }}><Icon d={GLYPHS.trash} /></button>
          </div>
        ))}
        <dialog ref={dialog} aria-label="Delete this voice?" onCancel={(event) => busy && event.preventDefault()}>
          <h2>Delete {doomed?.name}?</h2>
          <p>The voice is deleted here and at Sarvam, with every chapter it has read. The storyteller will read to you instead.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row">
            <button type="button" className="button" disabled={busy} onClick={() => dialog.current?.close()}>Keep it</button>
            <button type="button" className="button danger" disabled={busy} onClick={() => doomed && void remove(doomed.id)}>{busy ? "Deleting…" : "Delete voice"}</button>
          </div>
        </dialog>
      </section>

      {full ? (
        <section className="lv-card">
          <h3>You have {MOST_VOICES} voices</h3>
          <p className="lv-desc">That is the most you can save. Delete one to add another.</p>
        </section>
      ) : (
        <>
          <section className="lv-card">
            <h3>Add someone special <Icon d={GLYPHS.sparkles} size={18} /></h3>
            <p className="lv-desc">Sit with a grown-up you love, such as a parent or grandparent. They can record a short passage for your personal reading voice.</p>
            <div className="lv-gap">
              <label className="lv-label" htmlFor="lv-name">Whose voice is it?</label>
              <input id="lv-name" className="lv-input" maxLength={40} placeholder="e.g. Amma, Grandpa" value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="lv-gap" role="group" aria-labelledby="lv-language">
              <span className="lv-label" id="lv-language">Choose the language</span>
              <div className="lv-languages">
                <button type="button" className="lv-language" aria-pressed={language === "en"} onClick={() => pick("en")}>English<small>Record in English</small></button>
                <button type="button" className="lv-language" aria-pressed={language === "ta"} onClick={() => pick("ta")}>தமிழ் Tamil<small lang="ta">தமிழில் பதிவு செய்யவும்</small></button>
              </div>
            </div>
            <label className="lv-consent">
              <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
              <span><strong>They are 18 or older, they are here with me, and they want to do this.</strong><br />I confirm that the person whose voice is being recorded understands and agrees to the recording and voice creation.</span>
            </label>
            <div className="lv-notice">
              <Icon d={GLYPHS.lock} size={22} />
              <p><strong>Your voice, your privacy.</strong><br />The recording goes to Sarvam, which keeps a copy of the voice until you delete it. Readora doesn&apos;t keep the recording. Only you can hear the voice, and only when a book is read aloud.</p>
            </div>
          </section>

          <section className="lv-card">
            <h3>Let&apos;s record a passage <Icon d={GLYPHS.book} size={18} /></h3>
            <p className="lv-desc">A short, natural reading helps create a voice that sounds familiar. Ask them to read clearly and comfortably.</p>
            {!words && <button type="button" className="lv-btn" disabled={busy || !name.trim() || !agreed} onClick={() => void newWords(language)}><Icon d={GLYPHS.book} size={18} />{busy ? "Getting ready…" : "Show the passage"}</button>}
            {words && (
              <div className="lv-passage">
                <div className="lv-passage-top"><strong>Ask {name.trim()} to read this aloud</strong><span>{language === "ta" ? "TAMIL" : "ENGLISH"}</span></div>
                <blockquote className="lv-passage-text" lang={language}>{passage(language, words)}</blockquote>
                <p className="lv-passage-note">Read slowly and warmly, as if telling a story. The last four words change every time, so nobody can use an old recording.</p>
              </div>
            )}
          </section>

          <section className="lv-card">
            <h3>Record their voice <Icon d={GLYPHS.mic} size={18} /></h3>
            <p className="lv-desc">When you&apos;re ready, let them read the passage aloud. Make sure the microphone is working and the room is quiet.</p>
            <div className="lv-record">
              <button type="button" className="lv-mic" data-recording={recording || undefined} aria-label={recording ? "Stop recording" : "Start recording"} disabled={!recording && (state !== "idle" || busy)} onClick={() => {
                if (recording) return stop();
                if (!words) return setError(!name.trim() ? "Add whose voice it is first." : !agreed ? "Confirm that they agree first." : "Show the passage first, so they know what to read.");
                setError("");
                void start();
              }}>
                <Icon d={recording ? GLYPHS.stop : GLYPHS.mic} size={32} />
              </button>
              <p className="lv-record-title">{title}</p>
              <p className="lv-record-sub" role="status">{sub}</p>
              <div className="lv-wave" data-active={recording || undefined} aria-hidden="true">{Array.from({ length: 20 }, (_, i) => <span key={i} />)}</div>
              <p className="lv-time">{clock(recording ? MAX_SECONDS - left : 0)}</p>
              {(problem || error) && <p className="error" role="alert">{problem || error}</p>}
              <div className="lv-buttons">
                <button type="button" className="lv-btn" disabled={!ready || busy} onClick={() => { setWords(null); setProblem(""); setError(""); }}>Start over</button>
                <button type="button" className="lv-btn primary" disabled={!recording} onClick={stop}>Finish recording</button>
              </div>
            </div>
          </section>
        </>
      )}

      <section className="lv-card">
        <h3>How it works</h3>
        <div className="lv-steps">
          {STEPS.map(({ icon, title: step, text }) => (
            <div key={step}><Icon d={icon} size={24} /><strong>{step}</strong><p>{text}</p></div>
          ))}
        </div>
      </section>
    </div>
  );
}
