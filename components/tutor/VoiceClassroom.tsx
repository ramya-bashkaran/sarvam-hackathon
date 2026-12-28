"use client";

import { useCallback, useRef, useState } from "react";
import type { TutorLanguage } from "@/lib/tutor/types";
import { ProfessorBee, type ProfessorBeeAction } from "./ProfessorBee";
import { MicrophoneIcon, PauseIcon, SpeakerIcon, StopIcon } from "./TutorIcons";
import styles from "./VoiceClassroom.module.css";

export interface VoiceClassroomProps {
  language: TutorLanguage;
  latestAnswer?: string | null;
  onSpokenQuestion: (text: string) => void;
  isBusy?: boolean;
  className?: string;
}

export function VoiceClassroom({
  language,
  latestAnswer,
  onSpokenQuestion,
  isBusy = false,
  className,
}: VoiceClassroomProps) {
  const [recording, setRecording] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [statusText, setStatusText] = useState("Tap microphone to ask aloud");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [spokenQuestions, setSpokenQuestions] = useState<string[]>([]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopAudioPlayback = useCallback(() => {
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current = null;
    }
    setSpeaking(false);
  }, []);

  const speakText = useCallback(
    async (textToSpeak: string) => {
      if (!textToSpeak.trim()) return;
      stopAudioPlayback();
      setSpeaking(true);
      setStatusText("Professor Bee is speaking...");
      setErrorText(null);

      try {
        const response = await fetch("/api/tutor/voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: textToSpeak, language }),
        });

        if (!response.ok) {
          const body = await response.json().catch(() => ({ message: "" }));
          throw new Error(body.message || "Failed to generate voice speech");
        }

        const audioBlob = await response.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);
        currentAudioRef.current = audio;

        audio.onended = () => {
          setSpeaking(false);
          setStatusText("Tap microphone to ask aloud");
          URL.revokeObjectURL(audioUrl);
        };

        audio.onerror = () => {
          setSpeaking(false);
          setStatusText("Tap microphone to ask aloud");
          setErrorText("Audio playback error");
          URL.revokeObjectURL(audioUrl);
        };

        await audio.play();
      } catch (err) {
        setSpeaking(false);
        setStatusText("Tap microphone to ask aloud");
        setErrorText((err as Error).message || "Could not play voice response");
      }
    },
    [language, stopAudioPlayback],
  );

  const startRecording = async () => {
    stopAudioPlayback();
    setErrorText(null);
    audioChunksRef.current = [];

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorText("Microphone not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "audio/mp4";

      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        setStatusText("Transcribing your question with Sarvam Saaras...");

        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        if (audioBlob.size < 1000) {
          setStatusText("Tap microphone to ask aloud");
          return;
        }

        try {
          const form = new FormData();
          form.append("audio", audioBlob, "recording.webm");
          form.append("language", language);

          const res = await fetch("/api/tutor/voice", {
            method: "POST",
            body: form,
          });

          if (!res.ok) {
            const body = await res.json().catch(() => ({ message: "" }));
            throw new Error(body.message || "Failed to transcribe audio");
          }

          const { text } = await res.json();
          if (text && text.trim()) {
            setSpokenQuestions((prev) => [...prev, text.trim()]);
            setStatusText("Professor Bee is answering...");
            onSpokenQuestion(text.trim());
          } else {
            setStatusText("No speech recognized. Try again.");
          }
        } catch (err) {
          setErrorText((err as Error).message || "Transcription failed");
          setStatusText("Tap microphone to ask aloud");
        }
      };

      mediaRecorder.start();
      setRecording(true);
      setStatusText("Listening... (Tap mic again when done)");
    } catch {
      setErrorText("Microphone access denied or unavailable.");
      setRecording(false);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
    }
  };

  const toggleMic = () => {
    if (recording) {
      stopRecording();
    } else {
      void startRecording();
    }
  };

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

        <div className={styles.statusPill}>
          <span>{statusText}</span>
        </div>
      </div>

      {errorText && <div className={styles.errorBanner}>{errorText}</div>}

      <div className={styles.controls}>
        <button
          type="button"
          className={`${styles.micButton} ${recording ? styles.recording : ""}`}
          onClick={toggleMic}
          disabled={isBusy}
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
