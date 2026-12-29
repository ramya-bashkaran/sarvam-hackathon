"use client";

import {
  TUTOR_MODES,
  TUTOR_MODE_INFO,
  type TutorMode,
} from "@/lib/tutor/types";
import { ArrowRightIcon, CheckIcon, TutorModeIcon } from "./TutorIcons";
import styles from "./ModeSelector.module.css";

export interface ModeSelectorProps {
  selectedMode: TutorMode;
  onSelectMode: (mode: TutorMode) => void;
  onSelectSampleTopic?: (mode: TutorMode, topic: string) => void;
  className?: string;
}

const SAMPLE_TOPICS: Record<TutorMode, string[]> = {
  teach: [
    "How does quantum superposition work?",
    "Why is the sky blue?",
    "Photosynthesis made simple",
  ],
  book: [
    "Explain this chapter's main ideas",
    "Character motivations & history",
    "Deep-dive difficult vocabulary",
  ],
  research: [
    "Timeline of Fusion Energy breakthroughs",
    "Origin of the Tamil language scripts",
    "CRISPR gene editing ethics & progress",
  ],
  voice: [
    "Practice speaking about relativity",
    "Ask questions in Tamil / தமிழ்",
    "Socratic dialogue on philosophy",
  ],
};

export function ModeSelector({
  selectedMode,
  onSelectMode,
  onSelectSampleTopic,
  className,
}: ModeSelectorProps) {
  return (
    <section className={`${styles.container} ${className ?? ""}`.trim()} aria-label="Select Learning Mode">
      <div className={styles.intro}>
        <h2 className={styles.heading}>Choose Your Learning Journey</h2>
        <p className={styles.lead}>
          Professor Bee adapts pedagogy and tools to guide you through any concept, book chapter, or curiosity.
        </p>
      </div>

      <ul className={styles.grid}>
        {TUTOR_MODES.map((mode) => {
          const info = TUTOR_MODE_INFO[mode];
          const isSelected = mode === selectedMode;
          const samples = SAMPLE_TOPICS[mode] ?? [];

          return (
            <li key={mode}>
              <div
                className={`${styles.modeCard} ${isSelected ? styles.selected : ""}`}
                onClick={() => onSelectMode(mode)}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                onKeyDown={(e) => {
                  // The example questions are buttons of their own.
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectMode(mode);
                  }
                }}
              >
                <div>
                  <div className={styles.cardHeader}>
                    <div className={styles.iconWrapper} aria-hidden="true">
                      <TutorModeIcon mode={mode} size={26} />
                    </div>
                    <h3 className={styles.cardTitle}>{info.title}</h3>
                  </div>
                  <p className={styles.cardDesc}>{info.description}</p>
                </div>

                <div className={styles.samplesArea}>
                  <span className={styles.sampleLabel}>Example prompts:</span>
                  <div className={styles.sampleChips}>
                    {samples.map((topic, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={styles.sampleChip}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectMode(mode);
                          onSelectSampleTopic?.(mode, topic);
                        }}
                        title={`Start lesson on: "${topic}"`}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.selectIndicator}>
                  {isSelected ? (
                    <>
                      <CheckIcon size={14} />
                      <span>Active Mode</span>
                    </>
                  ) : (
                    <>
                      <span>Select Mode</span>
                      <ArrowRightIcon size={14} />
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
