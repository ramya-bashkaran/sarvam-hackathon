"use client";

import { useState } from "react";
import type { TutorQuizEvaluation, TutorQuizQuestion } from "@/lib/tutor/types";
import {
  CheckIcon,
  LightbulbIcon,
  StarIcon,
  TargetIcon,
  XMarkIcon,
} from "./TutorIcons";
import styles from "./QuizCard.module.css";

export interface QuizCardProps {
  quiz: TutorQuizQuestion;
  evaluation?: TutorQuizEvaluation | null;
  onAnswer?: (answer: string, selectedIndex?: number) => void;
  className?: string;
  disabled?: boolean;
}

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export function QuizCard({ quiz, evaluation, onAnswer, className, disabled = false }: QuizCardProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [openAnswer, setOpenAnswer] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const hasOptions = Boolean(quiz.options && quiz.options.length > 0);
  const correctIdx = quiz.correctIndex;
  const isAnswered = submitted || selectedIdx !== null || Boolean(evaluation);

  const handleSelectOption = (idx: number) => {
    if (disabled || isAnswered) return;
    setSelectedIdx(idx);
    setSubmitted(true);
    onAnswer?.(quiz.options?.[idx] ?? "", idx);
  };

  const handleOpenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!openAnswer.trim() || disabled || isAnswered) return;
    setSubmitted(true);
    onAnswer?.(openAnswer.trim());
  };

  const isOptionCorrect = (idx: number) => {
    if (correctIdx !== undefined) return idx === correctIdx;
    if (evaluation) return evaluation.isCorrect && selectedIdx === idx;
    return false;
  };

  const isOptionIncorrect = (idx: number) => {
    if (selectedIdx === idx) {
      if (correctIdx !== undefined) return idx !== correctIdx;
      if (evaluation) return !evaluation.isCorrect;
    }
    return false;
  };

  return (
    <div className={`${styles.card} ${className ?? ""}`.trim()} role="region" aria-label="Interactive Quiz">
      <div className={styles.header}>
        <span className={styles.badge}>
          <TargetIcon size={16} />
          <span>Knowledge Challenge</span>
        </span>
      </div>

      <p className={styles.question}>{quiz.question}</p>

      {hasOptions ? (
        <ul className={styles.optionsList}>
          {quiz.options?.map((opt, idx) => {
            const letter = LETTERS[idx] ?? String(idx + 1);
            let stateClass = "";
            if (isAnswered) {
              if (isOptionCorrect(idx)) {
                stateClass = styles.correct;
              } else if (isOptionIncorrect(idx)) {
                stateClass = styles.incorrect;
              } else if (selectedIdx === idx) {
                stateClass = styles.selected;
              }
            }

            return (
              <li key={`${idx}-${opt}`}>
                <button
                  type="button"
                  className={`${styles.optionButton} ${stateClass}`.trim()}
                  onClick={() => handleSelectOption(idx)}
                  disabled={disabled || isAnswered}
                  aria-pressed={selectedIdx === idx}
                >
                  <span className={styles.optionLetter}>{letter}</span>
                  <span className={styles.optionText}>{opt}</span>
                  {isAnswered && isOptionCorrect(idx) && (
                    <span aria-label="Correct">
                      <CheckIcon size={16} />
                    </span>
                  )}
                  {isAnswered && isOptionIncorrect(idx) && (
                    <span aria-label="Incorrect">
                      <XMarkIcon size={16} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <form className={styles.openEndedForm} onSubmit={handleOpenSubmit}>
          <textarea
            className={styles.textarea}
            placeholder="Type your explanation or reflection here..."
            value={openAnswer}
            onChange={(e) => setOpenAnswer(e.target.value)}
            disabled={disabled || isAnswered}
            rows={3}
          />
          {!isAnswered && (
            <button
              type="submit"
              className={`button ${styles.submitBtn}`}
              disabled={!openAnswer.trim() || disabled}
            >
              Submit Answer
            </button>
          )}
        </form>
      )}

      {isAnswered && (
        <div
          className={`${styles.feedbackBox} ${
            (correctIdx !== undefined && selectedIdx === correctIdx) || evaluation?.isCorrect
              ? styles.correct
              : styles.incorrect
          }`}
          role="status"
        >
          <div className={styles.feedbackTitle}>
            {(correctIdx !== undefined && selectedIdx === correctIdx) || evaluation?.isCorrect ? (
              <>
                <StarIcon size={18} />
                <span>Excellent! That&apos;s correct.</span>
              </>
            ) : (
              <>
                <LightbulbIcon size={18} />
                <span>Good try! Here&apos;s the key takeaway:</span>
              </>
            )}
          </div>
          {evaluation?.feedback && (
            <p className={styles.explanation}>{evaluation.feedback}</p>
          )}
          {quiz.explanation && (
            <p className={styles.explanation}>{quiz.explanation}</p>
          )}
          {evaluation && (evaluation.coveredPoints.length > 0 || evaluation.missingPoints.length > 0) && (
            <div className={styles.pointsList}>
              {evaluation.coveredPoints.map((p, i) => (
                <div key={i} className={styles.coveredPoint}>
                  <CheckIcon size={14} />
                  <span>{p}</span>
                </div>
              ))}
              {evaluation.missingPoints.map((p, i) => (
                <div key={i} className={styles.missingPoint}>○ To remember: {p}</div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
