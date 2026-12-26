"use client";
import Link from "next/link";
import { Hearts } from "@/components/play/Hearts";
import { RULES } from "@/lib/play/rules";
import type { QuizOffer, QuizResult as Result } from "@/lib/quiz/types";
import styles from "./quiz.module.css";

interface Props {
  quiz: QuizOffer;
  result: Result;
  onRetake: () => void;
  onDone: () => void;
}

/** The score, which answers were right, and what it did to lives and XP. */
export function QuizResult({ quiz, result, onRetake, onDone }: Props) {
  const { correct, total, low, locked, lives, xpAdded, firstAttempt } = result;
  return (
    <div className={styles.frame}>
      <div className={styles.summary}>
        <h1 className={styles.title}>Quiz done</h1>
        <h2 aria-live="polite">You got {correct} of {total}</h2>
        <Hearts lives={lives} />
        {xpAdded > 0
          ? <p>+{xpAdded} XP{low ? ", a smaller amount because three or more answers were wrong" : ""}.</p>
          : <p>No new XP this time. A retake adds XP only when it beats your best score.</p>}
        {low && firstAttempt && !locked && <p>You lost a life. You have {lives} of {RULES.maxLives} left. A retake won&apos;t cost another.</p>}
        {low && !firstAttempt && <p>A retake never costs a life.</p>}
        {!low && <p>Nicely done. Your lives are safe.</p>}
        {locked && (
          <p role="alert">
            That was your last life, so you can&apos;t take quizzes or move to another chapter for 30 minutes. You can keep reading this chapter. A game wins a life back sooner.
          </p>
        )}
      </div>

      <ol className={styles.review} aria-label="Your answers">
        {quiz.questions.map((q, i) => (
          <li key={i} className={result.right[i] ? styles.right : styles.wrong}>
            <b>{result.right[i] ? "Right" : "Not quite"}</b>
            <span lang={quiz.language}>{q.kind === "who_said" ? `${q.prompt} “${q.quote}”` : q.prompt}</span>
          </li>
        ))}
      </ol>

      <div className={styles.actions}>
        {!locked && <button className="button quiet" onClick={onRetake}>Retake the quiz</button>}
        {lives < RULES.maxLives && <Link className="button quiet" href="/play">Play a game to win a life</Link>}
        <button className="button" onClick={onDone}>Back to the chapter</button>
      </div>
    </div>
  );
}
