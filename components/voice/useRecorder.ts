"use client";
import { useEffect, useRef, useState } from "react";

const FORMATS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

interface Options {
  /** It stops by itself after this many seconds. */
  seconds: number;
  /** Gets the recording. The recorder is "working" until this finishes. `signal` stops when the reader leaves. */
  onRecorded: (audio: Blob, signal: AbortSignal) => Promise<void>;
  onBusy?: (busy: boolean) => void;
  sound?: MediaTrackConstraints;
  /** What to do when the browser can't record, such as " or type instead". */
  otherwise?: string;
}

/** Records from the microphone, and lets go of it when the reader stops or leaves. */
export function useRecorder({ seconds, onRecorded, onBusy, sound, otherwise = "" }: Options) {
  const [state, setState] = useState<"idle" | "asking" | "recording" | "working">("idle");
  const [left, setLeft] = useState(seconds);
  const [problem, setProblem] = useState("");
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
    const end = Date.now() + seconds * 1000;
    const timer = setInterval(() => {
      const now = Math.ceil((end - Date.now()) / 1000);
      setLeft(Math.max(0, now));
      if (now <= 0 && recorder.current?.state === "recording") recorder.current.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [state, seconds]);

  const finish = () => {
    setState("idle");
    onBusy?.(false);
  };

  async function start() {
    const signal = gone.current!.signal;
    setProblem("");
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return setProblem(`This browser can't record.${otherwise && " Type instead."}`);
    setState("asking");
    onBusy?.(true);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, ...sound } });
    } catch {
      if (signal.aborted) return;
      setProblem(`We can't reach your microphone. Allow it in your browser${otherwise}.`);
      return finish();
    }
    if (signal.aborted) return stream.getTracks().forEach((track) => track.stop());
    const pieces: Blob[] = [];
    const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
    const recording = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 48_000 });
    recorder.current = recording;
    recording.ondataavailable = (event) => void (event.data.size && pieces.push(event.data));
    recording.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      if (signal.aborted) return;
      setState("working");
      try {
        await onRecorded(new Blob(pieces, { type: recording.mimeType }), signal);
      } catch (error) {
        if (signal.aborted) return;
        setProblem(error instanceof TypeError ? "We couldn't reach Readora. Check your connection and try again." : (error as Error).message);
      }
      finish();
    };
    recording.start();
    setLeft(seconds);
    setState("recording");
  }

  return { state, left, problem, setProblem, start, stop: () => recorder.current?.stop() };
}
