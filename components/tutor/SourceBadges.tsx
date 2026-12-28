"use client";

import { useState } from "react";
import type { TutorSource } from "@/lib/tutor/types";
import { GlobeIcon, LinkIcon } from "./TutorIcons";
import styles from "./SourceBadges.module.css";

export interface SourceBadgesProps {
  sources: TutorSource[];
  className?: string;
  showSnippets?: boolean;
}

function cleanDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function SourceBadges({ sources, className, showSnippets = false }: SourceBadgesProps) {
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  if (!sources || sources.length === 0) return null;

  const toggleSnippet = (index: number) => {
    setExpanded((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  return (
    <div className={`${styles.container} ${className ?? ""}`.trim()} aria-label="Verified sources">
      <div className={styles.heading}>
        <GlobeIcon size={16} />
        <span>Verified Sources ({sources.length})</span>
      </div>
      <ul className={styles.badgesList}>
        {sources.map((source, index) => {
          const domain = cleanDomain(source.url);
          const isExpanded = showSnippets || Boolean(expanded[index]);

          return (
            <li key={`${source.url}-${index}`} className={styles.badgeItem}>
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.badgeLink}
                title={`${source.title} (${domain})`}
              >
                <LinkIcon size={14} />
                <span className={styles.sourceTitle}>{source.title || domain}</span>
              </a>
              {source.snippet && !showSnippets && (
                <button
                  type="button"
                  className={styles.snippetToggle}
                  onClick={() => toggleSnippet(index)}
                  aria-expanded={isExpanded}
                  title="Toggle source snippet"
                >
                  {isExpanded ? "▲" : "▼"}
                </button>
              )}
              {source.snippet && isExpanded && (
                <div className={styles.snippet}>{source.snippet}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
