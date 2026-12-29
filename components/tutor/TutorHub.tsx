"use client";

import { useCallback, useRef, useState } from "react";
import type { LibraryItem } from "@/lib/types";
import {
  TUTOR_MODE_INFO,
  type TutorEvent,
  type TutorLanguage,
  type TutorLevel,
  type TutorMode,
  type TutorSessionSummary,
  type TutorStage,
} from "@/lib/tutor/types";
import { BookChapterPicker } from "./BookChapterPicker";
import { ModeSelector } from "./ModeSelector";
import { TutorChatView, type ChatMessage } from "./TutorChatView";
import { TutorHeader } from "./TutorHeader";
import { TutorModeIcon } from "./TutorIcons";
import { VoiceClassroom } from "./VoiceClassroom";
import styles from "./TutorHub.module.css";

export interface TutorHubProps {
  initialSessions?: TutorSessionSummary[];
  library?: LibraryItem[];
  initialLevel?: TutorLevel;
  initialLanguage?: TutorLanguage;
}

export function TutorHub({
  initialSessions = [],
  library = [],
  initialLevel = "beginner",
  initialLanguage = "en",
}: TutorHubProps) {
  const [mode, setMode] = useState<TutorMode>("teach");
  const [level, setLevel] = useState<TutorLevel>(initialLevel);
  const [language, setLanguage] = useState<TutorLanguage>(initialLanguage);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [subject, setSubject] = useState<string>("");
  const [selectedBookId, setSelectedBookId] = useState<string | null>(
    library[0]?.book_id ?? null,
  );
  const [selectedChapter, setSelectedChapter] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [currentTool, setCurrentTool] = useState<string | null>(null);
  const [currentStage, setCurrentStage] = useState<TutorStage | null>(null);
  const [sessions, setSessions] = useState<TutorSessionSummary[]>(initialSessions);

  const abortControllerRef = useRef<AbortController | null>(null);

  const startNewLesson = useCallback(() => {
    abortControllerRef.current?.abort();
    setSessionId(null);
    setSubject("");
    setMessages([]);
    setIsStreaming(false);
    setCurrentTool(null);
    setCurrentStage(null);
  }, []);

  const handleSelectSample = (selectedMode: TutorMode, topic: string) => {
    setMode(selectedMode);
    startNewLesson();
    void sendMessage(topic, undefined, false, selectedMode);
  };

  const handleLoadSession = async (targetSessionId: string) => {
    try {
      const res = await fetch(`/api/tutor/session?sessionId=${targetSessionId}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.session) {
        setSessionId(data.session.id);
        setMode(data.session.mode);
        setSubject(data.session.subject);
        setLanguage(data.session.language);
        if (data.session.bookId) setSelectedBookId(data.session.bookId);
        if (data.session.chapterPosition != null) {
          setSelectedChapter(data.session.chapterPosition);
        }
      }
      if (Array.isArray(data.messages)) {
        setMessages(
          data.messages.map((m: { id: string; role: "reader" | "bee"; stage?: TutorStage; content: string }) => ({
            id: m.id,
            role: m.role,
            stage: m.stage,
            content: m.content,
          })),
        );
      }
    } catch {
      // Ignore load errors
    }
  };

  const handleDeleteSession = async (targetSessionId: string) => {
    try {
      const res = await fetch(`/api/tutor/session?sessionId=${targetSessionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== targetSessionId));
        if (sessionId === targetSessionId) {
          startNewLesson();
        }
      }
    } catch {
      // Ignore delete errors
    }
  };

  const sendMessage = async (
    text: string,
    stage?: TutorStage,
    think = false,
    overrideMode?: TutorMode,
    quizCard = false,
  ) => {
    const activeMode = overrideMode ?? mode;
    const activeSubject = subject || text;
    if (!subject) setSubject(activeSubject);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);
    setCurrentTool(null);

    const readerMsgId = crypto.randomUUID();
    const beeMsgId = crypto.randomUUID();

    setMessages((prev) => [
      ...prev,
      { id: readerMsgId, role: "reader", content: text, stage },
      { id: beeMsgId, role: "bee", content: "", stage },
    ]);

    try {
      const payload = {
        sessionId: sessionId ?? undefined,
        mode: activeMode,
        subject: activeSubject,
        message: text,
        // A quiz is over once it is answered. What the reader types next is about the lesson.
        stage: stage ?? (currentStage === "quiz" ? undefined : (currentStage ?? undefined)),
        quizCard,
        bookId: activeMode === "book" ? selectedBookId ?? undefined : undefined,
        chapterPosition: activeMode === "book" ? selectedChapter ?? undefined : undefined,
        language,
        level,
        think,
      };

      const response = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });

      if (!response.ok || !response.body) {
        const errJson = await response.json().catch(() => ({ message: "" }));
        setMessages((prev) =>
          prev.map((m) =>
            m.id === beeMsgId
              ? { ...m, error: errJson.message || "Something went wrong. Try again." }
              : m,
          ),
        );
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";

        for (const block of blocks) {
          if (!block.trim()) continue;
          const dataMatch = block.match(/^data:\s*(.+)$/m);
          if (!dataMatch) continue;

          try {
            const event = JSON.parse(dataMatch[1]) as TutorEvent;

            if (event.type === "session") {
              setSessionId(event.sessionId);
              setSessions((prev) => {
                if (prev.some((s) => s.id === event.sessionId)) return prev;
                return [
                  {
                    id: event.sessionId,
                    mode: activeMode,
                    subject: activeSubject,
                    bookId: activeMode === "book" ? selectedBookId : null,
                    chapterPosition: activeMode === "book" ? selectedChapter : null,
                    language,
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  },
                  ...prev,
                ];
              });
            } else if (event.type === "stage") {
              setCurrentStage(event.stage);
              setMessages((prev) =>
                prev.map((m) => (m.id === beeMsgId ? { ...m, stage: event.stage } : m)),
              );
            } else if (event.type === "text") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === beeMsgId ? { ...m, content: m.content + event.text } : m,
                ),
              );
            } else if (event.type === "tool") {
              setCurrentTool(event.tool);
              setMessages((prev) =>
                prev.map((m) => (m.id === beeMsgId ? { ...m, content: "" } : m)),
              );
            } else if (event.type === "quiz") {
              setMessages((prev) =>
                prev.map((m) => (m.id === beeMsgId ? { ...m, quiz: event.quiz } : m)),
              );
            } else if (event.type === "evaluation") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === beeMsgId ? { ...m, evaluation: event.evaluation } : m,
                ),
              );
            } else if (event.type === "done") {
              setCurrentTool(null);
            } else if (event.type === "error") {
              setMessages((prev) =>
                prev.map((m) => (m.id === beeMsgId ? { ...m, error: event.message } : m)),
              );
            }
          } catch {
            // Ignore JSON parse errors for partial chunks
          }
        }
      }
    } catch {
      if (!controller.signal.aborted) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === beeMsgId
              ? { ...m, error: "Connection interrupted. Try asking again." }
              : m,
          ),
        );
      }
    } finally {
      if (abortControllerRef.current === controller) {
        setIsStreaming(false);
        setCurrentTool(null);
      }
    }
  };

  const quizMe = () => void sendMessage(language === "ta" ? "என்னை ஒரு கேள்வி கேளுங்கள்." : "Quiz me on this.", "quiz", false, undefined, true);

  const latestBeeMessage = [...messages].reverse().find((m) => m.role === "bee")?.content ?? null;

  return (
    <div className={styles.hub}>
      <TutorHeader
        currentMode={mode}
        onModeChange={(newMode) => {
          setMode(newMode);
          if (messages.length === 0) startNewLesson();
        }}
        level={level}
        onLevelChange={setLevel}
        language={language}
        onLanguageChange={setLanguage}
        onNewLesson={startNewLesson}
        sessions={sessions}
        onLoadSession={handleLoadSession}
        onDeleteSession={handleDeleteSession}
      />

      {subject && (
        <div className={styles.activeLessonCard}>
          <div className={styles.lessonMeta}>
            <span className={styles.lessonIcon} aria-hidden="true">
              <TutorModeIcon mode={mode} size={22} />
            </span>
            <div>
              <span className={styles.lessonTag}>{TUTOR_MODE_INFO[mode]?.title ?? mode}</span>
              <h2 className={styles.lessonTitle}>{subject}</h2>
            </div>
          </div>
          <button
            type="button"
            className="button quiet small"
            onClick={startNewLesson}
            title="Start another lesson"
          >
            Switch Topic
          </button>
        </div>
      )}

      {mode === "book" && (
        <BookChapterPicker
          library={library}
          selectedBookId={selectedBookId}
          selectedChapter={selectedChapter}
          onSelectBook={setSelectedBookId}
          onSelectChapter={setSelectedChapter}
        />
      )}

      {messages.length === 0 && (
        <ModeSelector
          selectedMode={mode}
          onSelectMode={setMode}
          onSelectSampleTopic={handleSelectSample}
        />
      )}

      <div className={styles.mainStage}>
        {mode === "voice" && (
          <VoiceClassroom
            language={language}
            latestAnswer={latestBeeMessage}
            onSpokenQuestion={(q) => void sendMessage(q)}
            isBusy={isStreaming}
          />
        )}

        <TutorChatView
          messages={messages}
          isStreaming={isStreaming}
          currentTool={currentTool}
          onSendMessage={(t, st, th) => void sendMessage(t, st, th)}
          onQuiz={quizMe}
          onStopStreaming={() => abortControllerRef.current?.abort()}
          currentStage={currentStage}
          onStageSelect={(st) => {
            if (st === "quiz") return quizMe();
            setCurrentStage(st);
            void sendMessage(`Let's focus on the ${st} stage now.`, st);
          }}
          language={language}
        />
      </div>
    </div>
  );
}
