"use client";

import { TUTOR_MODE_INFO, type TutorMode } from "@/lib/tutor/types";
import styles from "./ModeSelector.module.css";

export interface ModeSelectorProps {
  selectedMode: TutorMode;
  onSelectSampleTopic?: (topic: string) => void;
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

/** What the chosen way does, and a few questions to start with. The way itself is chosen in the header. */
export function ModeSelector({ selectedMode, onSelectSampleTopic, className }: ModeSelectorProps) {
  return (
    <section className={`${styles.container} ${className ?? ""}`.trim()} aria-label="Ways to start">
      <p className={styles.lead}>{TUTOR_MODE_INFO[selectedMode].description}</p>
      <div className={styles.sampleChips}>
        {SAMPLE_TOPICS[selectedMode].map((topic) => (
          <button
            key={topic}
            type="button"
            className={styles.sampleChip}
            onClick={() => onSelectSampleTopic?.(topic)}
            title={`Start lesson on: "${topic}"`}
          >
            {topic}
          </button>
        ))}
      </div>
    </section>
  );
}
