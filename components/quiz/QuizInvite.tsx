"use client";
import { Bee } from "@/components/bee/Bee";
import type { ThemeKey } from "@/lib/themes";
import styles from "./quiz.module.css";

interface Props {
  outfit: ThemeKey;
  skipsLeft: number;
  /** "new" has not been tried or skipped. */
  status: "new" | "taken" | "skipped";
  locked: boolean;
  busy: boolean;
  message: string;
  onTake: () => void;
  onSkip: () => void;
}

/** BookieBee asks whether the reader wants a short quiz on the chapter. */
export function QuizInvite({ outfit, skipsLeft, status, locked, busy, message, onTake, onSkip }: Props) {
  const heading = status === "taken" ? "Quiz again?" : status === "skipped" ? "Changed your mind?" : "Ready for a quick quiz?";
  return (
    <section className={styles.invite} aria-labelledby="quiz-invite">
      <Bee outfit={outfit} size={72} />
      <div>
        <h2 id="quiz-invite">{heading}</h2>
        {locked
          ? <p>You&apos;re out of lives for now, so quizzes are closed. You can keep reading this chapter.</p>
          : <p>A few short questions on this chapter. BookieBee stays quiet while you answer. A low score costs a life, the first time only.</p>}
        {status === "new" && !locked && <p>{skipsLeft > 0 ? `You can skip ${skipsLeft} more ${skipsLeft === 1 ? "quiz" : "quizzes"} in this book.` : "You've used all your skips in this book, so take this quiz to go on."}</p>}
        {message && <p role="alert">{message}</p>}
      </div>
      {!locked && (
        <div className={styles.buttons}>
          <button className="button" onClick={onTake} disabled={busy}>{status === "taken" ? "Take it again" : "Take the quiz"}</button>
          {status === "new" && skipsLeft > 0 && <button className="button quiet" onClick={onSkip} disabled={busy}>Skip</button>}
        </div>
      )}
    </section>
  );
}
