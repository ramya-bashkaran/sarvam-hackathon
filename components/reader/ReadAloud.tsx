"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { SPEEDS } from "@/components/podcast/Listen";
import { usePlayer } from "@/components/podcast/usePlayer";
import { createClient } from "@/lib/supabase/client";
import { clipAt, clipsOf, placeIn } from "@/lib/narrate";
import type { ThemeKey } from "@/lib/themes";
import { useSettings } from "./useSettings";

export interface Spot {
  paragraph: number;
  offset: number;
}

interface Props {
  bookId: string;
  chapter: number;
  title: string;
  bookTitle: string;
  paragraphs: string[];
  outfit: ThemeKey;
  /** Where to start. A new spot moves the voice there. */
  from: Spot;
  /** Something else needs the sound, such as a talk with BookieBee. */
  hold: boolean;
  /** Hears where the voice is. `jumped` means the reader chose this place, so the page should turn to it. */
  onPlace: (spot: Spot, jumped: boolean) => void;
  onNext?: () => void;
  onTalk?: () => void;
  onClose: () => void;
}

const ICONS = {
  play: "M8 5.5v13l11-6.5Z",
  pause: "M7 5h3.5v14H7ZM13.5 5H17v14h-3.5Z",
  back: "M18 6v12l-9-6ZM6 6h2.2v12H6Z",
  skip: "M6 6v12l9-6ZM15.8 6H18v12h-2.2Z",
};
const Icon = ({ name }: { name: keyof typeof ICONS }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d={ICONS[name]} /></svg>;

/** Reads the chapter aloud from a small bar at the bottom. The page follows along. */
export function ReadAloud({ bookId, chapter, title, bookTitle, paragraphs, outfit, from, hold, onPlace, onNext, onTalk, onClose }: Props) {
  const clips = useMemo(() => clipsOf(paragraphs), [paragraphs]);
  const onTime = useCallback((clip: number, played: number) => clips[clip] && onPlace(placeIn(clips[clip], played), false), [clips, onPlace]);
  const { settings: { loved }, change } = useSettings();
  /** What the reader calls the voice they copied. Empty when they have none, and then the storyteller reads. */
  const [lovedName, setLovedName] = useState("");
  const { state, turn, speed, problem, play, pause, resume, changeSpeed } = usePlayer(`/api/narrate/${bookId}/${chapter}`, clips.length, onTime, 1, loved ? "?voice=loved" : "");
  const started = useRef<Spot | null>(null);

  const go = useCallback((clip: number, played = 0) => {
    onPlace(placeIn(clips[clip], played), true);
    void play(clip, played);
  }, [clips, onPlace, play]);

  useEffect(() => {
    let left = false;
    void createClient().from("reader_voices").select("name").maybeSingle<{ name: string }>().then(({ data }) => { if (!left && data) setLovedName(data.name); });
    return () => { left = true; };
  }, []);

  // A new voice starts the same part again, if one was playing.
  const heard = useRef(loved);
  useEffect(() => {
    if (heard.current === loved) return;
    heard.current = loved;
    if (state === "playing" || state === "loading") go(turn);
  }, [loved, state, turn, go]);

  // Starts from the reader's tap. Phones only allow sound that a tap began.
  useEffect(() => {
    if (!clips.length || started.current === from) return;
    started.current = from;
    const { clip, played } = clipAt(clips, from.paragraph, from.offset);
    go(clip, played);
  }, [clips, from, go]);

  const stop = useRef(pause);
  useEffect(() => { stop.current = pause; });
  useEffect(() => { if (hold) stop.current(); }, [hold]);

  // The buttons on a locked phone or a headset.
  const busy = state === "playing" || state === "loading";
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session || typeof MediaMetadata === "undefined") return;
    session.metadata = new MediaMetadata({ title, artist: bookTitle, album: "Readora" });
    const actions: [MediaSessionAction, () => void][] = [
      ["play", resume], ["pause", pause], ["previoustrack", () => turn > 0 && go(turn - 1)], ["nexttrack", () => turn < clips.length - 1 && go(turn + 1)],
    ];
    actions.forEach(([name, run]) => session.setActionHandler(name, run));
    return () => actions.forEach(([name]) => session.setActionHandler(name, null));
  });

  if (!clips.length) return null;
  return (
    <section className="read-aloud" aria-label="Read to me">
      {problem && <p className="error small" role="alert">{problem}</p>}
      <span className="voice" data-speaking={state === "playing" || undefined}><Bee outfit={outfit} size={40} /></span>
      <div className="now">
        <p className="small" role="status">{state === "loading" ? "Finding the voice…" : state === "done" ? "That's the chapter." : state === "paused" ? "Paused" : `Part ${turn + 1} of ${clips.length}`}</p>
        <progress max={clips.length} value={state === "done" ? clips.length : turn} aria-label="How much has been read" />
      </div>
      {state === "done" ? (
        <>
          {onTalk && <button className="button" onClick={onTalk}>Talk it through</button>}
          {onNext && <button className="button quiet" onClick={onNext}>Next chapter</button>}
        </>
      ) : (
        <>
          <button className="round" aria-label="Back a part" disabled={turn === 0} onClick={() => go(turn - 1)}><Icon name="back" /></button>
          <button className="round main" aria-label={busy ? "Pause" : "Play"} onClick={busy ? pause : resume}><Icon name={busy ? "pause" : "play"} /></button>
          <button className="round" aria-label="Skip a part" disabled={turn >= clips.length - 1} onClick={() => go(turn + 1)}><Icon name="skip" /></button>
          <select aria-label="Speed" value={speed} onChange={(e) => changeSpeed(Number(e.target.value))}>{SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}</select>
          {lovedName && (
            <select className="who" aria-label="Voice" value={loved ? "loved" : ""} onChange={(e) => change({ loved: e.target.value === "loved" })}>
              <option value="">Storyteller</option>
              <option value="loved">{lovedName}</option>
            </select>
          )}
        </>
      )}
      <button className="round" aria-label="Stop reading to me" onClick={onClose}>×</button>
    </section>
  );
}
