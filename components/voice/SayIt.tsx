"use client";
import { useEffect, useRef, useState } from "react";
import { MAX_SECONDS } from "@/lib/voice";

const FORMATS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

interface Props {
  language: "en" | "ta";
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
  const [state, setState] = useState<"idle" | "asking" | "recording" | "writing">("idle");
  const [left, setLeft] = useState(MAX_SECONDS);
  const [problem, setProblem] = useState("");
  const [tidied, setTidied] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const gone = useRef<AbortController | null>(null);

  useEffect(() => {
    const work = new AbortController();
    gone.current = work;
    return () => {
      work.abort();
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (state !== "recording") return;
    const end = Date.now() + MAX_SECONDS * 1000;
    const timer = setInterval(() => {
      const seconds = Math.ceil((end - Date.now()) / 1000);
      setLeft(Math.max(0, seconds));
      if (seconds <= 0 && recorder.current?.state === "recording") recorder.current.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [state]);

  const finish = () => {
    setState("idle");
    onBusy?.(false);
  };

  async function start() {
    const signal = gone.current!.signal;
    setProblem("");
    setTidied(false);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return setProblem("This browser can't record. Type instead.");
    setState("asking");
    onBusy?.(true);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch {
      if (signal.aborted) return;
      setProblem("We can't reach your microphone. Allow it in your browser, or type instead.");
      return finish();
    }
    if (signal.aborted) return stream.getTracks().forEach((track) => track.stop());
    const pieces: Blob[] = [];
    const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
    const recording = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 48_000 });
    recorder.current = recording;
    recording.ondataavailable = (event) => void (event.data.size && pieces.push(event.data));
    recording.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (!signal.aborted) void write(new Blob(pieces, { type: recording.mimeType }), signal);
    };
    recording.start();
    setLeft(MAX_SECONDS);
    setState("recording");
  }

  async function write(audio: Blob, signal: AbortSignal) {
    setState("writing");
    const form = new FormData();
    form.set("audio", audio, "recording");
    form.set("language", language);
    if (note) form.set("note", "1");
    if (about) {
      form.set("bookId", about.bookId);
      form.set("chapter", String(about.chapter));
    }
    try {
      const response = await fetch("/api/listen", { method: "POST", body: form, signal });
      const body = await response.json().catch(() => null);
      if (response.ok) {
        onText(body.text);
        setTidied(body.tidied === true);
      } else setProblem(body?.message ?? "We couldn't turn that into text. Try again, or type instead.");
    } catch {
      if (signal.aborted) return;
      setProblem("We couldn't reach Readora. Check your connection and try again.");
    }
    finish();
  }

  return (
    <span className="say-it">
      {state === "recording" ? (
        <button type="button" className="button danger" onClick={() => recorder.current?.stop()}>Stop ({left})</button>
      ) : (
        <button type="button" className="button quiet" disabled={disabled || state !== "idle"} title="Your recording goes to Sarvam to be turned into text. Readora doesn't keep it." onClick={() => void start()}>
          {state === "writing" ? "Writing…" : note ? "Speak it" : "Say it"}
        </button>
      )}
      <span className="sr-only" role="status">{state === "recording" ? "Recording" : state === "writing" ? "Turning your words into text" : ""}</span>
      {tidied && <span className="muted small" role="status">Tidied up. Check that it says what you meant.</span>}
      {problem && <span className="error small" role="alert">{problem}</span>}
    </span>
  );
}
