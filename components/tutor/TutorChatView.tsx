"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  TUTOR_STAGES,
  TUTOR_STAGE_INFO,
  type TutorLanguage,
  type TutorQuizEvaluation,
  type TutorQuizQuestion,
  type TutorSource,
  type TutorStage,
} from "@/lib/tutor/types";
import { ProfessorBee, type ProfessorBeeAction } from "./ProfessorBee";
import { QuizCard } from "./QuizCard";
import { SourceBadges } from "./SourceBadges";
import { StageCard } from "./StageCard";
import {
  BrainIcon,
  BridgeIcon,
  GearIcon,
  GlobeIcon,
  HelpCircleIcon,
  MicrophoneIcon,
  RefreshIcon,
  RulerIcon,
  StopIcon,
  TargetIcon,
  TutorStageIcon,
} from "./TutorIcons";
import styles from "./TutorChatView.module.css";

export interface ChatMessage {
  id: string;
  role: "reader" | "bee";
  stage?: TutorStage | null;
  content: string;
  sources?: TutorSource[];
  quiz?: TutorQuizQuestion | null;
  evaluation?: TutorQuizEvaluation | null;
  note?: string;
  error?: string;
}

export interface TutorChatViewProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  currentTool?: string | null;
  onSendMessage: (text: string, stage?: TutorStage, think?: boolean) => void;
  onStopStreaming?: () => void;
  currentStage?: TutorStage | null;
  onStageSelect?: (stage: TutorStage) => void;
  language: TutorLanguage;
  className?: string;
}

const DEFAULT_CHIPS = [
  { label: "Give me an analogy", text: "Can you explain this with a real-world analogy?", stage: "analogy" as TutorStage, Icon: BridgeIcon },
  { label: "Technical depth", text: "How does this work in technical detail under the hood?", stage: "depth" as TutorStage, Icon: GearIcon },
  { label: "Concrete example", text: "Give me a step-by-step concrete example.", stage: "example" as TutorStage, Icon: RulerIcon },
  { label: "Knowledge check", text: "Give me a reflection question to test my understanding.", stage: "check" as TutorStage, Icon: HelpCircleIcon },
  { label: "Quiz me", text: "Test my mastery with a challenge question.", stage: "quiz" as TutorStage, Icon: TargetIcon },
  { label: "Verified sources", text: "What are the authoritative scientific and historical sources?", stage: "sources" as TutorStage, Icon: GlobeIcon },
  { label: "Simplify", text: "Can you explain that more simply?", stage: "intro" as TutorStage, Icon: RefreshIcon },
];

export function TutorChatView({
  messages,
  isStreaming,
  currentTool,
  onSendMessage,
  onStopStreaming,
  currentStage,
  onStageSelect,
  language,
  className,
}: TutorChatViewProps) {
  const [inputText, setInputText] = useState("");
  const [selectedStage, setSelectedStage] = useState<TutorStage | undefined>(currentStage ?? undefined);
  const [thinkDeeper, setThinkDeeper] = useState(false);
  const [recordingDictation, setRecordingDictation] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, currentTool, isStreaming]);

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isStreaming) return;
    onSendMessage(trimmed, selectedStage, thinkDeeper);
    setInputText("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleChipClick = (chip: (typeof DEFAULT_CHIPS)[0]) => {
    if (isStreaming) return;
    onSendMessage(chip.text, chip.stage, thinkDeeper);
  };

  const toggleDictation = async () => {
    if (recordingDictation) {
      mediaRecorderRef.current?.stop();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecordingDictation(false);
        const blob = new Blob(chunks, { type: "audio/webm" });
        if (blob.size < 1000) return;

        try {
          const form = new FormData();
          form.append("audio", blob, "dictation.webm");
          form.append("language", language);
          const res = await fetch("/api/tutor/voice", { method: "POST", body: form });
          if (res.ok) {
            const { text } = await res.json();
            if (text) setInputText((prev) => `${prev} ${text}`.trim());
          }
        } catch {
          // Ignore dictation errors
        }
      };

      mr.start();
      setRecordingDictation(true);
    } catch {
      setRecordingDictation(false);
    }
  };

  const beeAction: ProfessorBeeAction = isStreaming
    ? currentTool
      ? "searching_web"
      : "explaining"
    : "idle";

  return (
    <div className={`${styles.container} ${className ?? ""}`.trim()}>
      <div className={styles.messagesList} role="log" aria-live="polite">
        {messages.map((m) => {
          if (m.role === "reader") {
            return (
              <div key={m.id} className={`${styles.messageRow} ${styles.reader}`}>
                <div className={styles.bubble}>{m.content}</div>
              </div>
            );
          }

          return (
            <div key={m.id} className={`${styles.messageRow} ${styles.bee}`}>
              <div className={styles.beeHeader}>
                <ProfessorBee size={28} action="explaining" animated={false} />
                <span className={styles.beeName}>Professor Bee</span>
              </div>

              {m.stage ? (
                <StageCard
                  stage={m.stage}
                  onNextStage={(next) => onStageSelect?.(next)}
                >
                  <p>{m.content}</p>
                </StageCard>
              ) : (
                <div className={styles.bubble}>{m.content}</div>
              )}

              {m.quiz && (
                <QuizCard
                  quiz={m.quiz}
                  evaluation={m.evaluation}
                  onAnswer={(answer) => onSendMessage(answer, "quiz", thinkDeeper)}
                />
              )}

              {m.sources && m.sources.length > 0 && (
                <SourceBadges sources={m.sources} />
              )}

              {m.error && <div className={styles.errorBanner}>{m.error}</div>}
              {m.note && <div className="notice small">{m.note}</div>}
            </div>
          );
        })}

        {isStreaming && (
          <div className={`${styles.messageRow} ${styles.bee}`}>
            <div className={styles.beeHeader}>
              <ProfessorBee size={32} action={beeAction} animated={true} />
              <span className={styles.beeName}>Professor Bee is teaching…</span>
            </div>
            {currentTool && (
              <div className={styles.toolBanner}>
                <span className={styles.toolSpinner} aria-hidden="true">
                  <GearIcon size={16} />
                </span>
                <span>{currentTool}</span>
              </div>
            )}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {!isStreaming && (
        <div className={styles.chipsSection}>
          <span className={styles.chipsLabel}>Suggested next steps:</span>
          <div className={styles.chipsList}>
            {DEFAULT_CHIPS.map((chip, idx) => {
              const ChipIcon = chip.Icon;
              return (
                <button
                  key={idx}
                  type="button"
                  className={styles.chipBtn}
                  onClick={() => handleChipClick(chip)}
                >
                  <ChipIcon size={14} />
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <form className={styles.inputArea} onSubmit={handleSubmit}>
        <div className={styles.stageBar} role="group" aria-label="Select stage focus">
          {TUTOR_STAGES.map((s) => {
            const info = TUTOR_STAGE_INFO[s];
            const isSelected = selectedStage === s;
            return (
              <button
                key={s}
                type="button"
                className={`${styles.stagePill} ${isSelected ? styles.activeStage : ""}`}
                onClick={() => {
                  const nextStage = isSelected ? undefined : s;
                  setSelectedStage(nextStage);
                  if (nextStage) onStageSelect?.(nextStage);
                }}
              >
                <TutorStageIcon stage={s} size={16} />
                <span>{info.title}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.inputRow}>
          <textarea
            ref={textareaRef}
            className={styles.textarea}
            placeholder="Ask Professor Bee anything..."
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isStreaming}
            rows={1}
          />

          <button
            type="button"
            className={`${styles.micDictateBtn} ${recordingDictation ? styles.recording : ""}`}
            onClick={toggleDictation}
            title={recordingDictation ? "Stop dictation" : "Dictate question with voice"}
            aria-label="Dictate question"
          >
            {recordingDictation ? <StopIcon size={18} /> : <MicrophoneIcon size={18} />}
          </button>

          {isStreaming ? (
            <button
              type="button"
              className={`button quiet ${styles.sendBtn}`}
              onClick={onStopStreaming}
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              className={`button ${styles.sendBtn}`}
              disabled={!inputText.trim()}
            >
              Send
            </button>
          )}
        </div>

        <div className={styles.inputControls}>
          <div className={styles.optionsGroup}>
            <label className={styles.thinkToggle} title="Use deep Sarvam-105B reasoning">
              <input
                type="checkbox"
                checked={thinkDeeper}
                onChange={(e) => setThinkDeeper(e.target.checked)}
              />
              <span className={styles.thinkLabel}>
                <BrainIcon size={16} />
                <span>Deep Think</span>
              </span>
            </label>
          </div>
          <span className="small muted">Press Enter to send, Shift+Enter for new line</span>
        </div>
      </form>
    </div>
  );
}
