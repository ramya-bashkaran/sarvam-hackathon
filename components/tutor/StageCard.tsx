"use client";

import { useState, type ReactNode } from "react";
import {
  TUTOR_STAGE_INFO,
  getNextStage,
  type TutorStage,
} from "@/lib/tutor/types";
import { ArrowRightIcon, TutorStageIcon } from "./TutorIcons";
import styles from "./StageCard.module.css";

export interface StageCardProps {
  stage: TutorStage;
  title?: string;
  children: ReactNode;
  onNextStage?: (next: TutorStage) => void;
  className?: string;
  defaultExpanded?: boolean;
}

export function StageCard({
  stage,
  title,
  children,
  onNextStage,
  className,
  defaultExpanded = true,
}: StageCardProps) {
  const info = TUTOR_STAGE_INFO[stage];
  const next = getNextStage(stage);
  const isDepthStage = stage === "depth";
  const [depthOpen, setDepthOpen] = useState(defaultExpanded);

  return (
    <article
      className={`${styles.stageCard} ${className ?? ""}`.trim()}
      data-stage={stage}
      role="region"
      aria-label={`Lesson stage: ${info.title}`}
    >
      <div className={styles.header}>
        <div className={styles.stageBadge}>
          <TutorStageIcon stage={stage} size={16} />
          <span>{info.title}</span>
        </div>
        <span className={styles.stepIndicator}>Stage {info.step} of 7</span>
      </div>

      {title && <h3 className={styles.title}>{title}</h3>}

      {isDepthStage && (
        <button
          type="button"
          className={styles.depthToggle}
          onClick={() => setDepthOpen((open) => !open)}
          aria-expanded={depthOpen}
        >
          <span>{depthOpen ? "▼ Collapse Technical Breakdown" : "▶ Expand Technical Breakdown"}</span>
        </button>
      )}

      {(!isDepthStage || depthOpen) && (
        <div className={`${styles.content} ${isDepthStage ? styles.depthCollapsible : ""}`.trim()}>
          {children}
        </div>
      )}

      {next && onNextStage && (
        <div className={styles.nextStageAction}>
          <button
            type="button"
            className={`button quiet ${styles.nextStageBtn}`}
            onClick={() => onNextStage(next)}
          >
            <span>Proceed to {TUTOR_STAGE_INFO[next].title}</span>
            <ArrowRightIcon size={14} />
          </button>
        </div>
      )}
    </article>
  );
}
