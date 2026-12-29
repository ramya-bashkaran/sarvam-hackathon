"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TutorLanguage } from "@/lib/tutor/types";
import { useRecorder } from "@/components/voice/useRecorder";
import { hearQuestion } from "@/lib/tutor/hear";
import { mostlyIn } from "@/lib/languages";
import { MAX_SECONDS } from "@/lib/voice";
import { ProfessorBee, type ProfessorBeeAction } from "./ProfessorBee";
import { MicrophoneIcon, PauseIcon, SpeakerIcon, StopIcon } from "./TutorIcons";
import styles from "./VoiceClassroom.module.css";

export interface VoiceClassroomProps {
  language: TutorLanguage;
  latestAnswer?: string | null;
  onSpokenQuestion: (text: string) => void;
  isBusy?: boolean;
  /** Whether the latest answer is whole, so it can be read aloud by itself. */
  readAloud?: boolean;
  className?: string;
}

export function VoiceClassroom({
  language,
  latestAnswer,
  onSpokenQuestion,
  isBusy = false,
  readAloud = true,
  className,
}: VoiceClassroomProps) {
  const [speaking, setSpeaking] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [spokenQuestions, setSpokenQuestions] = useState<string[]>([]);

  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  /** Goes up at every stop, so sound that arrives after one isn't played. */
  const stopsRef = useRef(0);

  const stopAudioPlayback = useCallback(() => {
    stopsRef.current += 1;
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current = null;
    }
    setSpeaking(false);
  }, []);

  // Leaving the page, or starting another lesson, ends the voice too.
  useEffect(() => stopAudioPlayback, [stopAudioPlayback]);

  const speakText = useCallback(
    async (textToSpeak: string) => {
      if (!textToSpeak.trim()) return;
      stopAudioPlayback();
      const stops = stopsRef.current;
      setSpeaking(true);
      setErrorText(null);

      try {
        const response = await fetch("/api/tutor/voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // An answer from before the reader changed the language keeps the voice it was written for.
          body: JSON.stringify({ text: textToSpeak, language: mostlyIn(textToSpeak) }),
        });

        if (!response.ok) {
          const body = await response.json().catch(() => ({ message: "" }));
          throw new Error(body.message || "Professor Bee couldn't say that aloud. You can still read it.");
        }

        const audioBlob = await response.blob();
        if (stops !== stopsRef.current) return;
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);
        currentAudioRef.current = audio;

        audio.onended = () => {
          setSpeaking(false);
          URL.revokeObjectURL(audioUrl);
        };

        audio.onerror = () => {
          setSpeaking(false);
          setErrorText("The sound didn't play. Try again.");
          URL.revokeObjectURL(audioUrl);
        };

        await audio.play();
      } catch (err) {
        // Stopping in the middle isn't a problem to tell about.
        if (stops !== stopsRef.current) return;
        setSpeaking(false);
        // A browser may hold back sound it wasn't asked for. The button below still works.
        setErrorText((err as Error).name === "NotAllowedError" ? "Tap Listen to Lesson to hear Professor Bee." : (err as Error).message || "Could not play voice response");
      }
    },
    [stopAudioPlayback],
  );

  // Each new answer is read aloud as soon as it is complete. An answer that was already there when this opened is not.
  const wasBusyRef = useRef(isBusy);
  useEffect(() => {
    const finished = wasBusyRef.current && !isBusy;
    wasBusyRef.current = isBusy;
    if (finished && readAloud && latestAnswer) void speakText(latestAnswer);
  }, [isBusy, latestAnswer, readAloud, speakText]);

  const recorder = useRecorder({
    seconds: MAX_SECONDS,
    otherwise: ", or type instead",
    onRecorded: async (audio, signal) => {
      const heard = await hearQuestion(audio, language, signal);
      setSpokenQuestions((prev) => [...prev, heard]);
      onSpokenQuestion(heard);
    },
  });
  const recording = recorder.state === "recording";

  const toggleMic = () => {
    if (recording) return recorder.stop();
    stopAudioPlayback();
    setErrorText(null);
    void recorder.start();
  };

  const problem = errorText || recorder.problem;
  const statusText = recording
    ? `Listening… tap again when you're done (${recorder.left} seconds left)`
    : recorder.state === "working"
      ? "Writing down what you said…"
      : isBusy
        ? "Professor Bee is answering…"
        : speaking
          ? "Professor Bee is speaking…"
          : "Tap the microphone to ask aloud";

  const currentAction: ProfessorBeeAction = isBusy
    ? "thinking"
    : recording
      ? "quizzing"
      : speaking
        ? "explaining"
        : "happy";

  return (
    <div className={`${styles.container} ${className ?? ""}`.trim()} role="region" aria-label="Voice Classroom">
      <div className={styles.stageArea}>
        <div className={styles.avatarRings}>
          <span
            className={`${styles.pulseRing} ${
              recording
                ? `${styles.active} ${styles.listening}`
                : speaking
                  ? `${styles.active} ${styles.speaking}`
                  : ""
            }`}
          />
          <ProfessorBee
            size={130}
            action={currentAction}
            animated={true}
            showBubble={true}
          />
        </div>

        <div className={styles.statusPill} role="status">
          <span>{statusText}</span>
        </div>
      </div>

      {problem && <div className={styles.errorBanner} role="alert">{problem}</div>}

      <div className={styles.controls}>
        <button
          type="button"
          className={`${styles.micButton} ${recording ? styles.recording : ""}`}
          onClick={toggleMic}
          disabled={isBusy || recorder.state === "asking" || recorder.state === "working"}
          aria-label={recording ? "Stop speaking" : "Start speaking"}
          title={recording ? "Click to stop recording" : "Click to speak with microphone"}
        >
          {recording ? <StopIcon size={24} /> : <MicrophoneIcon size={24} />}
        </button>

        {latestAnswer && (
          <button
            type="button"
            className={`button quiet ${styles.listenButton}`}
            onClick={() => {
              if (speaking) {
                stopAudioPlayback();
              } else {
                void speakText(latestAnswer);
              }
            }}
          >
            {speaking ? (
              <>
                <PauseIcon size={18} />
                <span>Pause Voice</span>
              </>
            ) : (
              <>
                <SpeakerIcon size={18} />
                <span>Listen to Lesson</span>
              </>
            )}
          </button>
        )}

        {(recording || speaking) && (
          <div className={styles.waveVisualizer} aria-hidden="true">
            <span className={`${styles.waveBar} ${styles.active}`} />
            <span className={`${styles.waveBar} ${styles.active}`} />
            <span className={`${styles.waveBar} ${styles.active}`} />
            <span className={`${styles.waveBar} ${styles.active}`} />
            <span className={`${styles.waveBar} ${styles.active}`} />
          </div>
        )}
      </div>

      {(spokenQuestions.length > 0 || Boolean(latestAnswer)) && (
        <div className={styles.transcriptArea} aria-label="Spoken Conversation Transcript">
          {spokenQuestions.map((q, idx) => (
            <div key={`q-${idx}`} className={`${styles.transcriptLine} ${styles.reader}`}>
              <span className={styles.transcriptSpeaker}>You</span>
              <p className={styles.transcriptText}>{q}</p>
            </div>
          ))}
          {latestAnswer && (
            <div className={`${styles.transcriptLine} ${styles.bee}`}>
              <span className={styles.transcriptSpeaker}>Professor Bee</span>
              <p className={styles.transcriptText}>{latestAnswer}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
