"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  TUTOR_MODES,
  TUTOR_MODE_INFO,
  TUTOR_STAGES,
  TUTOR_STAGE_INFO,
  type TutorLanguage,
  type TutorLevel,
  type TutorMode,
  type TutorQuizEvaluation,
  type TutorQuizQuestion,
  type TutorStage,
} from "@/lib/tutor/types";
import { useRecorder } from "@/components/voice/useRecorder";
import { stageAsk } from "@/lib/tutor/asks";
import { hearQuestion } from "@/lib/tutor/hear";
import { MAX_SECONDS } from "@/lib/voice";
import { LessonText } from "./LessonText";
import { ProfessorBee, type ProfessorBeeAction } from "./ProfessorBee";
import { QuizCard } from "./QuizCard";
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
  quiz?: TutorQuizQuestion | null;
  evaluation?: TutorQuizEvaluation | null;
  note?: string;
  error?: string;
}

export interface TutorChatViewProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  currentTool?: string | null;
  /** False when it can't be sent, so the reader's words stay in the box. */
  onSendMessage: (text: string, stage?: TutorStage, think?: boolean) => boolean;
  /** Asks for a question to answer with a tap. */
  onQuiz: () => void;
  onStopStreaming?: () => void;
  onStageSelect?: (stage: TutorStage) => void;
  mode: TutorMode;
  onModeChange: (mode: TutorMode) => void;
  level: TutorLevel;
  onLevelChange: (level: TutorLevel) => void;
  language: TutorLanguage;
  onLanguageChange: (language: TutorLanguage) => void;
  className?: string;
}

const DEFAULT_CHIPS = [
  { label: "Give me an analogy", text: "Can you explain this with a real-world analogy?", stage: "analogy" as TutorStage, Icon: BridgeIcon },
  { label: "Technical depth", text: "How does this work in technical detail under the hood?", stage: "depth" as TutorStage, Icon: GearIcon },
  { label: "Concrete example", text: "Give me a step-by-step concrete example.", stage: "example" as TutorStage, Icon: RulerIcon },
  { label: "Knowledge check", text: "Give me a reflection question to test my understanding.", stage: "check" as TutorStage, Icon: HelpCircleIcon },
  { label: "Quiz me", text: "Test my mastery with a challenge question.", stage: "quiz" as TutorStage, Icon: TargetIcon },
  { label: "What next", text: "What should I learn next?", stage: "sources" as TutorStage, Icon: GlobeIcon },
  { label: "Simplify", text: "Can you explain that more simply?", stage: "intro" as TutorStage, Icon: RefreshIcon },
];

export function TutorChatView({
  messages,
  isStreaming,
  currentTool,
  onSendMessage,
  onQuiz,
  onStopStreaming,
  onStageSelect,
  mode,
  onModeChange,
  level,
  onLevelChange,
  language,
  onLanguageChange,
  className,
}: TutorChatViewProps) {
  const [inputText, setInputText] = useState("");
  const [thinkDeeper, setThinkDeeper] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const quizRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // A quiz is taller than a line of chat, so its question goes to the middle of the screen.
    if (messages.at(-1)?.quiz) quizRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    else if (messages.length) messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, currentTool, isStreaming]);

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isStreaming) return;
    // No step goes along: a step belongs to one answer, and this may be the reply to a question Professor Bee asked.
    if (!onSendMessage(trimmed, undefined, thinkDeeper)) return;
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
    if (chip.stage === "quiz") onQuiz();
    else onSendMessage(stageAsk(chip.stage, language, chip.text), chip.stage, thinkDeeper);
  };

  const dictation = useRecorder({
    seconds: MAX_SECONDS,
    otherwise: ", or type instead",
    onRecorded: async (audio, signal) => {
      const heard = await hearQuestion(audio, language, signal);
      setInputText((prev) => `${prev} ${heard}`.trim());
    },
  });
  const recordingDictation = dictation.state === "recording";

  const beeAction: ProfessorBeeAction = isStreaming
    ? currentTool
      ? "looking"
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

              {m.quiz ? (
                // It marks itself, so nothing is sent and nothing keeps the learner waiting.
                <div ref={quizRef}><QuizCard quiz={m.quiz} /></div>
              ) : m.stage ? (
                <StageCard
                  stage={m.stage}
                  onNextStage={(next) => onStageSelect?.(next)}
                >
                  <LessonText>{m.content}</LessonText>
                </StageCard>
              ) : m.content && (
                <div className={styles.bubble}><LessonText>{m.content}</LessonText></div>
              )}

              {m.error && <div className={styles.errorBanner}>{m.error.replace("BookieBee", "Professor Bee")}</div>}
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

      {!isStreaming && messages.length > 0 && (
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
        {/* The stages belong to a lesson, so they wait until there is one. */}
        {messages.length > 0 && <div className={styles.stageBar} role="group" aria-label="Select stage focus">
          {TUTOR_STAGES.map((s) => {
            const info = TUTOR_STAGE_INFO[s];
            const isSelected = messages.at(-1)?.stage === s;
            return (
              <button
                key={s}
                type="button"
                className={`${styles.stagePill} ${isSelected ? styles.activeStage : ""}`}
                disabled={isStreaming}
                onClick={() => {
                  if (s === "quiz") onQuiz();
                  else onStageSelect?.(s);
                }}
              >
                <TutorStageIcon stage={s} size={16} />
                <span>{info.title}</span>
              </button>
            );
          })}
        </div>}

        <div className={styles.inputRow}>
          <textarea
            ref={textareaRef}
            className={styles.textarea}
            placeholder="Ask anything…"
            aria-label="Ask Professor Bee"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isStreaming}
            rows={1}
          />

          <button
            type="button"
            className={`${styles.micDictateBtn} ${recordingDictation ? styles.recording : ""}`}
            onClick={recordingDictation ? dictation.stop : () => void dictation.start()}
            disabled={isStreaming || dictation.state === "asking" || dictation.state === "working"}
            title={recordingDictation ? "Stop recording" : "Say your question"}
            aria-label={recordingDictation ? "Stop recording" : "Say your question"}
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

        {dictation.problem && <p className={styles.errorBanner} role="alert">{dictation.problem}</p>}
        <p className="small muted" role="status">
          {recordingDictation ? `Listening. ${dictation.left} seconds left.` : dictation.state === "working" ? "Writing down what you said…" : ""}
        </p>

        <div className={`${styles.picks} picks-up`}>
          <select aria-label="Way to learn" value={mode} onChange={(e) => onModeChange(e.target.value as TutorMode)}>
            {TUTOR_MODES.map((m) => <option key={m} value={m}>{TUTOR_MODE_INFO[m].title}</option>)}
          </select>
          <select aria-label="Your level" value={level} onChange={(e) => onLevelChange(e.target.value as TutorLevel)}>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
          <select aria-label="Language" value={language} onChange={(e) => onLanguageChange(e.target.value as TutorLanguage)}>
            <option value="en">English</option>
            <option value="ta">தமிழ்</option>
          </select>
        </div>

        <div className={styles.inputControls}>
          <div className={styles.optionsGroup}>
            <label className={styles.thinkToggle} title="Takes longer, and thinks harder">
              <input
                type="checkbox"
                checked={thinkDeeper}
                onChange={(e) => setThinkDeeper(e.target.checked)}
              />
              <span className={styles.thinkLabel}>
                <BrainIcon size={16} />
                <span>Think longer</span>
              </span>
            </label>
          </div>
          <span className="small muted"><span className={styles.keys}>Press Enter to send, Shift+Enter for a new line. </span>Professor Bee can make mistakes, so check important facts.</span>
        </div>
      </form>
    </div>
  );
}
