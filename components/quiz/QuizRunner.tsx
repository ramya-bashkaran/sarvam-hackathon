"use client";
import { useEffect, useRef, useState } from "react";
import type { QuizOffer } from "@/lib/quiz/types";
import styles from "./quiz.module.css";

interface Props {
  quiz: QuizOffer;
  chapterTitle: string;
  submitting: boolean;
  problem: string;
  onFinish: (answers: number[]) => void;
  onLeave: () => void;
}

/** One question at a time, with nothing but the question on screen. */
export function QuizRunner({ quiz, chapterTitle, submitting, problem, onFinish, onLeave }: Props) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => quiz.questions.map(() => null));
  const heading = useRef<HTMLLegendElement>(null);
  const question = quiz.questions[index];
  const last = index === quiz.questions.length - 1;
  const chosen = answers[index];

  // Moving to a new question puts the reader at its start, for screen readers and keyboards.
  useEffect(() => heading.current?.focus(), [index]);

  return (
    <div className={styles.frame}>
      <div className={styles.top}>
        <h1 className={styles.title}>{chapterTitle}</h1>
        <button type="button" className="button quiet" onClick={onLeave} disabled={submitting}>Leave quiz</button>
      </div>
      <p className={styles.count} role="status">Question {index + 1} of {quiz.questions.length}</p>
      <div className={styles.meter} aria-hidden="true"><span style={{ width: `${((index + 1) / quiz.questions.length) * 100}%` }} /></div>

      <form onSubmit={(event) => { event.preventDefault(); if (chosen !== null && last && answers.every((a) => a !== null)) onFinish(answers as number[]); }}>
        <fieldset className={styles.question} key={index}>
          <legend ref={heading} tabIndex={-1} lang={quiz.language}>{question.prompt}</legend>
          {question.quote && <blockquote className={styles.quote} lang={quiz.language}>{question.quote}</blockquote>}
          <div className={styles.options}>
            {question.options.map((option, i) => (
              <label key={i} className={styles.option} lang={quiz.language}>
                <input
                  type="radio" name={`question-${index}`} value={i} checked={chosen === i}
                  onChange={() => setAnswers((all) => all.map((a, n) => (n === index ? i : a)))}
                />
                <span className={styles.mark} aria-hidden="true" />
                <span>{option}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {problem && <p className="notice" role="alert">{problem}</p>}
        <div className={styles.actions}>
          {index > 0 && <button type="button" className="button quiet" onClick={() => setIndex(index - 1)} disabled={submitting}>Back</button>}
          {last
            ? <button className="button" disabled={submitting || answers.some((a) => a === null)}>{submitting ? "Checking…" : "Finish quiz"}</button>
            : <button type="button" className="button" disabled={chosen === null} onClick={() => setIndex(index + 1)}>Next question</button>}
        </div>
      </form>
    </div>
  );
}
