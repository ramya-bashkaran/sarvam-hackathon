"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { QuizOffer, QuizResult as Result } from "@/lib/quiz/types";
import { QuizResult } from "./QuizResult";
import { QuizRunner } from "./QuizRunner";
import styles from "./quiz.module.css";

export interface QuizOutcome {
  /** True once a quiz has been handed in, so the page can show new lives and XP. */
  attempted: boolean;
  /** True when the quiz couldn't be made, so the reader isn't held back for it. */
  unavailable: boolean;
}

interface Props {
  bookId: string;
  chapter: number;
  chapterTitle: string;
  language: "en" | "ta";
  onClose: (outcome: QuizOutcome) => void;
}

type Stage =
  | { name: "loading" }
  | { name: "failed"; message: string; locked: boolean }
  | { name: "run"; quiz: QuizOffer }
  | { name: "result"; quiz: QuizOffer; result: Result };

const asJson = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const reason = async (response: Response) => ((await response.json().catch(() => null))?.message as string | undefined) ?? "Something went wrong. Try again.";

/** The quiz on its own screen. BookieBee, notes and the other reading tools are not here on purpose. */
export function QuizScreen({ bookId, chapter, chapterTitle, language, onClose }: Props) {
  const [stage, setStage] = useState<Stage>({ name: "loading" });
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState("");
  const attempted = useRef(false);
  const started = useRef(false);

  const load = useCallback(async () => {
    setStage({ name: "loading" });
    try {
      const response = await fetch("/api/quiz", asJson({ bookId, chapter, language }));
      if (!response.ok) return setStage({ name: "failed", message: await reason(response), locked: response.status === 423 });
      setStage({ name: "run", quiz: (await response.json()) as QuizOffer });
    } catch {
      setStage({ name: "failed", message: "We couldn't reach Readora. Check your connection and try again.", locked: false });
    }
  }, [bookId, chapter, language]);

  useEffect(() => {
    // React runs effects twice while developing. One request is enough, and it costs an AI allowance.
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  async function finish(quiz: QuizOffer, answers: number[]) {
    setSubmitting(true);
    setProblem("");
    try {
      const response = await fetch("/api/quiz/answer", asJson({ quizId: quiz.id, answers }));
      if (!response.ok) return setProblem(await reason(response));
      attempted.current = true;
      setStage({ name: "result", quiz, result: (await response.json()) as Result });
    } catch {
      setProblem("We couldn't reach Readora. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const close = (unavailable = false) => onClose({ attempted: attempted.current, unavailable });

  return (
    <div className={styles.screen} role="dialog" aria-modal="true" aria-label={`Quiz: ${chapterTitle}`}>
      {stage.name === "loading" && (
        <div className={styles.frame} role="status">
          <h1 className={styles.title}>Getting your quiz ready…</h1>
          <p>BookieBee is reading the chapter to write your questions. This can take half a minute.</p>
        </div>
      )}
      {stage.name === "failed" && (
        <div className={styles.frame}>
          <h1 className={styles.title}>The quiz isn&apos;t ready</h1>
          <p className="notice" role="alert">{stage.message}</p>
          <div className={styles.actions}>
            {!stage.locked && <button className="button quiet" onClick={() => void load()}>Try again</button>}
            <button className="button" onClick={() => close(!stage.locked)}>Back to the chapter</button>
          </div>
        </div>
      )}
      {stage.name === "run" && (
        <QuizRunner
          key={stage.quiz.id + stage.quiz.attempts}
          quiz={stage.quiz} chapterTitle={chapterTitle} submitting={submitting} problem={problem}
          onFinish={(answers) => void finish(stage.quiz, answers)} onLeave={() => close()}
        />
      )}
      {stage.name === "result" && (
        <QuizResult
          quiz={stage.quiz} result={stage.result}
          onRetake={() => { setProblem(""); setStage({ name: "run", quiz: { ...stage.quiz, attempts: stage.quiz.attempts + 1 } }); }}
          onDone={() => close()}
        />
      )}
    </div>
  );
}
