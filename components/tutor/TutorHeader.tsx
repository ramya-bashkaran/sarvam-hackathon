"use client";

import { useState } from "react";
import { TUTOR_MODE_INFO, type TutorSessionSummary } from "@/lib/tutor/types";
import { ProfessorBee } from "./ProfessorBee";
import {
  CloseIcon,
  HistoryIcon,
  SparklesIcon,
  TrashIcon,
  TutorModeIcon,
} from "./TutorIcons";
import styles from "./TutorHeader.module.css";

export interface TutorHeaderProps {
  onNewLesson: () => void;
  sessions?: TutorSessionSummary[];
  onLoadSession?: (sessionId: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  className?: string;
}

export function TutorHeader({
  onNewLesson,
  sessions = [],
  onLoadSession,
  onDeleteSession,
  className,
}: TutorHeaderProps) {
  const [historyOpen, setHistoryOpen] = useState(false);

  return (
    <header className={`${styles.header} ${className ?? ""}`.trim()}>
      <div className={styles.topRow}>
        <div className={styles.branding}>
          <ProfessorBee size={48} animated={true} action="idle" />
          <div className={styles.titleArea}>
            <h1 className={styles.title}>
              <span>Professor Bee</span>
              <span className={styles.aiBadge}>AI Tutor</span>
            </h1>
            <p className={styles.subtitle}>
              Learn anything by talking it through, powered by Sarvam AI
            </p>
          </div>
        </div>

        <div className={styles.topActions}>
          <button
            type="button"
            className={`button quiet ${styles.actionBtn}`}
            onClick={() => setHistoryOpen((open) => !open)}
            aria-expanded={historyOpen}
            aria-label="Lessons"
            title="View past learning sessions"
          >
            <HistoryIcon size={18} />
            <span className={styles.actionLabel}>Lessons</span>
            {sessions.length > 0 && (
              <span className={styles.historyBadge}>{sessions.length}</span>
            )}
          </button>

          <button
            type="button"
            className={`button ${styles.actionBtn}`}
            onClick={onNewLesson}
            aria-label="New lesson"
            title="Start a new lesson topic"
          >
            <SparklesIcon size={18} />
            <span className={styles.actionLabel}>New lesson</span>
          </button>
        </div>
      </div>

      {historyOpen && (
        <div className={styles.historyDrawer} role="region" aria-label="Lesson history">
          <div className={styles.historyHeader}>
            <h2 className={styles.historyTitle}>Your lessons</h2>
            <button
              type="button"
              className="button quiet"
              onClick={() => setHistoryOpen(false)}
              aria-label="Close lesson history"
            >
              <CloseIcon size={18} />
            </button>
          </div>

          {sessions.length === 0 ? (
            <p className={styles.emptyHistory}>No previous lessons yet. Ask Professor Bee anything to start!</p>
          ) : (
            <ul className={styles.historyList}>
              {sessions.map((s) => (
                <li key={s.id} className={styles.historyItem}>
                  <div className={styles.historyInfo}>
                    <span className={styles.historySubject}>{s.subject}</span>
                    <span className={styles.historyMeta}>
                      <span className={styles.historyModeTag}>
                        <TutorModeIcon mode={s.mode} size={14} />
                        <span>{TUTOR_MODE_INFO[s.mode]?.title ?? s.mode}</span>
                      </span>
                      <span>•</span>
                      <span>{s.language.toUpperCase()}</span>
                      <span>•</span>
                      <span>{new Date(s.createdAt).toLocaleDateString()}</span>
                    </span>
                  </div>
                  <div className={styles.historyActions}>
                    {onLoadSession && (
                      <button
                        type="button"
                        className="button quiet"
                        onClick={() => {
                          onLoadSession(s.id);
                          setHistoryOpen(false);
                        }}
                      >
                        Resume
                      </button>
                    )}
                    {onDeleteSession && (
                      <button
                        type="button"
                        className="button quiet danger"
                        onClick={() => onDeleteSession(s.id)}
                        title="Delete lesson"
                        aria-label={`Delete lesson on ${s.subject}`}
                      >
                        <TrashIcon size={16} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </header>
  );
}
