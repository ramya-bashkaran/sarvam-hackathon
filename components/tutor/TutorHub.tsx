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
import { stageAsk } from "@/lib/tutor/asks";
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
  /** The reader stopped the latest answer, so half of it isn't read aloud. */
  const [stopped, setStopped] = useState(false);
  const [currentTool, setCurrentTool] = useState<string | null>(null);
  /** Goes up with every new lesson, so the voice classroom starts afresh. */
  const [lesson, setLesson] = useState(0);
  const [sessions, setSessions] = useState<TutorSessionSummary[]>(initialSessions);
  const [problem, setProblem] = useState("");

  const abortControllerRef = useRef<AbortController | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  /** What was asked last, so a question that failed can be asked again. */
  const lastAskRef = useRef<Parameters<typeof sendMessage> | null>(null);

  const startNewLesson = useCallback(() => {
    abortControllerRef.current?.abort();
    setSessionId(null);
    setSubject("");
    setMessages([]);
    setIsStreaming(false);
    setCurrentTool(null);
    setProblem("");
    setLesson((n) => n + 1);
  }, []);

  // A lesson keeps the way it was started, so another way, book or chapter is a new one. The old lesson stays under "Lessons".
  const changeMode = (next: TutorMode) => {
    if (next === mode) return;
    startNewLesson();
    setMode(next);
  };
  const changeBook = (bookId: string) => {
    startNewLesson();
    setSelectedBookId(bookId);
    setSelectedChapter(null);
  };
  const changeChapter = (chapter: number | null) => {
    startNewLesson();
    setSelectedChapter(chapter);
  };

  /** Sends nothing when the lesson needs a book and there is none. The reader is shown where to get one. */
  const ask = (text: string, stage?: TutorStage, think = false, inMode = mode, quizCard = false): boolean => {
    if (inMode === "book" && !selectedBookId) {
      setMode("book");
      requestAnimationFrame(() => pickerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return false;
    }
    void sendMessage(text, stage, think, inMode, quizCard);
    return true;
  };

  const handleLoadSession = async (targetSessionId: string) => {
    const failed = "We couldn't open that lesson. Try again.";
    setProblem("");
    try {
      const res = await fetch(`/api/tutor/session?sessionId=${targetSessionId}`);
      if (!res.ok) return setProblem(failed);
      const data = await res.json();
      if (data.session) {
        startNewLesson();
        setSessionId(data.session.id);
        setMode(data.session.mode);
        setSubject(data.session.subject);
        setLanguage(data.session.language);
        if (data.session.bookId) setSelectedBookId(data.session.bookId);
        setSelectedChapter(data.session.chapterPosition ?? null);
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
      setProblem(failed);
    }
  };

  const handleDeleteSession = async (targetSessionId: string) => {
    const failed = "We couldn't delete that lesson. Try again.";
    setProblem("");
    try {
      const res = await fetch(`/api/tutor/session?sessionId=${targetSessionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== targetSessionId));
        if (sessionId === targetSessionId) {
          startNewLesson();
        }
      } else setProblem(failed);
    } catch {
      setProblem(failed);
    }
  };

  const sendMessage = async (
    text: string,
    stage?: TutorStage,
    think = false,
    overrideMode?: TutorMode,
    quizCard = false,
  ) => {
    lastAskRef.current = [text, stage, think, overrideMode, quizCard];
    const activeMode = overrideMode ?? mode;
    const activeSubject = subject || text;
    if (!subject) setSubject(activeSubject);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);
    setStopped(false);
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
        stage,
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

  /** A question that got no answer isn't saved, so the new try takes its place. */
  const retry = () => {
    if (!lastAskRef.current) return;
    setMessages((prev) => prev.slice(0, -2));
    void sendMessage(...lastAskRef.current);
  };

  const quizMe = () => void ask(stageAsk("quiz", language), "quiz", false, mode, true);

  const latestBeeMessage = [...messages].reverse().find((m) => m.role === "bee") ?? null;

  return (
    <div className={styles.hub}>
      <TutorHeader
        onNewLesson={startNewLesson}
        sessions={sessions}
        onLoadSession={handleLoadSession}
        onDeleteSession={handleDeleteSession}
      />
      {problem && <p className="error" role="alert">{problem}</p>}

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
        <div ref={pickerRef}>
          <BookChapterPicker
            library={library}
            selectedBookId={selectedBookId}
            selectedChapter={selectedChapter}
            onSelectBook={changeBook}
            onSelectChapter={changeChapter}
          />
        </div>
      )}

      {messages.length === 0 && (
        <ModeSelector
          selectedMode={mode}
          onSelectSampleTopic={(topic) => void ask(topic)}
        />
      )}

      <div className={styles.mainStage}>
        {mode === "voice" && (
          <VoiceClassroom
            key={lesson}
            language={language}
            latestAnswer={latestBeeMessage?.content ?? null}
            readAloud={!stopped && !latestBeeMessage?.error}
            onSpokenQuestion={(q) => void ask(q)}
            isBusy={isStreaming}
          />
        )}

        <TutorChatView
          messages={messages}
          isStreaming={isStreaming}
          currentTool={currentTool}
          onSendMessage={ask}
          onQuiz={quizMe}
          onRetry={retry}
          onStopStreaming={() => {
            setStopped(true);
            abortControllerRef.current?.abort();
          }}
          onStageSelect={(st) => {
            if (st === "quiz") return quizMe();
            ask(stageAsk(st, language), st);
          }}
          mode={mode}
          onModeChange={changeMode}
          level={level}
          onLevelChange={setLevel}
          language={language}
          onLanguageChange={setLanguage}
        />
      </div>
    </div>
  );
}
