"use client";

import { useState } from "react";
import {
  TUTOR_MODES,
  TUTOR_MODE_INFO,
  type TutorLanguage,
  type TutorLevel,
  type TutorMode,
  type TutorSessionSummary,
} from "@/lib/tutor/types";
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
  currentMode: TutorMode;
  onModeChange: (mode: TutorMode) => void;
  level: TutorLevel;
  onLevelChange: (level: TutorLevel) => void;
  language: TutorLanguage;
  onLanguageChange: (language: TutorLanguage) => void;
  onNewLesson: () => void;
  sessions?: TutorSessionSummary[];
  onLoadSession?: (sessionId: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  className?: string;
}

const LEVEL_LABELS: Record<TutorLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export function TutorHeader({
  currentMode,
  onModeChange,
  level,
  onLevelChange,
  language,
  onLanguageChange,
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
            title="View past learning sessions"
          >
            <HistoryIcon size={18} />
            <span>Lessons</span>
            {sessions.length > 0 && (
              <span className={styles.historyBadge}>{sessions.length}</span>
            )}
          </button>

          <button
            type="button"
            className={`button ${styles.actionBtn}`}
            onClick={onNewLesson}
            title="Start a new lesson topic"
          >
            <SparklesIcon size={18} />
            <span>New Lesson</span>
          </button>
        </div>
      </div>

      <div className={styles.controlsRow}>
        <nav className={styles.modePills} aria-label="Learning Modes">
          {TUTOR_MODES.map((mode) => {
            const info = TUTOR_MODE_INFO[mode];
            const isActive = mode === currentMode;
            return (
              <button
                key={mode}
                type="button"
                className={`${styles.modePill} ${isActive ? styles.active : ""}`}
                onClick={() => onModeChange(mode)}
                aria-pressed={isActive}
              >
                <TutorModeIcon mode={mode} size={18} />
                <span>{info.title}</span>
              </button>
            );
          })}
        </nav>

        <div className={styles.toggles}>
          <select
            className={styles.levelSelect}
            value={level}
            onChange={(e) => onLevelChange(e.target.value as TutorLevel)}
            aria-label="Learner Proficiency Level"
          >
            <option value="beginner">{LEVEL_LABELS.beginner}</option>
            <option value="intermediate">{LEVEL_LABELS.intermediate}</option>
            <option value="advanced">{LEVEL_LABELS.advanced}</option>
          </select>

          <div className={styles.langToggle} role="group" aria-label="Language selection">
            <button
              type="button"
              className={`${styles.langOption} ${language === "en" ? styles.active : ""}`}
              onClick={() => onLanguageChange("en")}
              aria-pressed={language === "en"}
              title="Learn in English"
            >
              EN
            </button>
            <button
              type="button"
              className={`${styles.langOption} ${language === "ta" ? styles.active : ""}`}
              onClick={() => onLanguageChange("ta")}
              aria-pressed={language === "ta"}
              title="தமிழில் கற்கவும்"
            >
              தமிழ்
            </button>
          </div>
        </div>
      </div>

      {historyOpen && (
        <div className={styles.historyDrawer} role="region" aria-label="Lesson history">
          <div className={styles.historyHeader}>
            <h2 className={styles.historyTitle}>Your Learning Lessons</h2>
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
