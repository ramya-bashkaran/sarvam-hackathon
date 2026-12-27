"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { Lives } from "@/components/play/Lives";
import { Panel } from "@/components/reader/Panel";
import type { PlayStatus } from "@/lib/play/types";
import { DIFFICULTY, GAP, type Answered, type Marked, type Quiz as QuizData } from "@/lib/quiz/types";
import { createClient } from "@/lib/supabase/client";
import type { ThemeKey } from "@/lib/themes";

interface Props {
  bookId: string;
  chapter: number;
  chapterTitle: string;
  language: "en" | "ta";
  outfit: ThemeKey;
  onGo: (paragraph: number) => void;
  onTalk: () => void;
  onClose: () => void;
}

const WAITING = "You're out of lives for now, so this quiz will wait for you. Win one back in a game, or come back tomorrow morning. Reading, BookieBee and your cards are always open.";

/** Five questions about the chapter. Each answer is marked on the server. */
export function Quiz({ bookId, chapter, chapterTitle, language: preferred, outfit, onGo, onTalk, onClose }: Props) {
  const [language, setLanguage] = useState(preferred);
  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [status, setStatus] = useState<PlayStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const work = useRef<AbortController | null>(null);

  useEffect(() => {
    let current = true;
    void createClient().rpc("play_status").then(({ data }) => current && data && setStatus(data as PlayStatus));
    return () => {
      current = false;
      work.current?.abort();
    };
  }, []);

  async function open(fresh = false) {
    setBusy(true);
    setProblem("");
    work.current = new AbortController();
    const { signal } = work.current;
    try {
      const response = await fetch("/api/quiz", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId, chapter, language, fresh }), signal,
      });
      const body = await response.json().catch(() => null);
      if (response.ok) setQuiz(body);
      else setProblem(body?.message ?? "We couldn't make the quiz. Try again.");
    } catch {
      if (!signal.aborted) setProblem("We couldn't reach Readora. Check your connection and try again.");
    }
    if (!signal.aborted) setBusy(false);
  }

  const lives = status?.lives ?? 5;
  return (
    <Panel title="Chapter quiz" onClose={onClose}>
      <div className="row spread"><Lives left={lives} />{quiz && <span className="muted small">{DIFFICULTY[quiz.difficulty]}</span>}</div>
      {quiz ? (
        <Questions
          key={quiz.id} quiz={quiz} outfit={outfit} busy={busy} problem={problem} onGo={onGo} onTalk={onTalk} onAgain={() => void open(true)}
          lives={lives} game={`/play?book=${bookId}&chapter=${chapter}`} onLives={(left) => setStatus((s) => (s ? { ...s, lives: left } : s))}
        />
      ) : (
        <div className="stack">
          <Bee outfit={outfit} size={96} />
          <p>Up to five questions about <strong>{chapterTitle}</strong>. A wrong answer costs a life, and BookieBee shows you why.</p>
          <label>
            Language
            <select value={language} disabled={busy} onChange={(e) => setLanguage(e.target.value as "en" | "ta")}>
              <option value="en">English</option>
              <option value="ta" lang="ta">தமிழ் (Tamil)</option>
            </select>
          </label>
          {problem && <p className="error" role="alert">{problem}</p>}
          {lives === 0 && <Link className="button quiet" href={`/play?book=${bookId}&chapter=${chapter}`}>Play for a life</Link>}
          <button className="button" disabled={busy} onClick={() => void open()}>{busy ? "Writing your questions…" : "Start the quiz"}</button>
          <p className="muted small" role="status">{busy ? "This takes up to half a minute the first time." : "Quizzes get harder or gentler as you go."}</p>
        </div>
      )}
    </Panel>
  );
}

function Questions({ quiz, outfit, busy, problem, lives, game, onLives, onGo, onTalk, onAgain }: {
  quiz: QuizData; outfit: ThemeKey; busy: boolean; problem: string; lives: number; game: string; onLives: (left: number) => void;
  onGo: (paragraph: number) => void; onTalk: () => void; onAgain: () => void;
}) {
  const [answers, setAnswers] = useState(quiz.answers);
  const firstOpen = quiz.questions.findIndex((_, i) => !quiz.answers.some((a) => a.question === i));
  const [at, setAt] = useState(firstOpen < 0 ? quiz.questions.length : firstOpen);
  const [picked, setPicked] = useState<number | null>(null);
  const [earned, setEarned] = useState(0);
  const [trouble, setTrouble] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), [at]);

  async function answer(choice: number) {
    setPicked(choice);
    setTrouble("");
    const { data, error } = await createClient().rpc("answer_quiz", { quiz: quiz.id, question: at, choice });
    const marked = data as Marked | null;
    if (error || !marked) setTrouble("We couldn't check that answer. Try again.");
    else if (marked.status === "no_lives") {
      onLives(0);
      setTrouble(WAITING);
    } else {
      onLives(marked.lives);
      setEarned((sum) => sum + marked.xp);
      setAnswers((all) => [...all.filter((a) => a.question !== at), marked]);
    }
    setPicked(null);
  }

  if (at >= quiz.questions.length) {
    const right = answers.filter((a) => a.correct).length;
    return (
      <div className="stack quiz">
        <Bee outfit={outfit} size={96} />
        <h3 ref={heading} tabIndex={-1}>{right} of {quiz.questions.length} right</h3>
        <p role="status">{earned > 0 && <strong>+{earned} XP. </strong>}{right === quiz.questions.length ? "You read that chapter closely." : "Look back at the ones you missed. That's where the chapter sticks."}</p>
        <ol className="quiz-review" lang={quiz.language}>
          {quiz.questions.map((q, i) => {
            const past = answers.find((a) => a.question === i);
            return past && (
              <li key={i} data-correct={past.correct}>
                <p>{q.question.replace(GAP, `“${q.options[past.answer]}”`)}</p>
                <p className="small"><strong>{past.correct ? "Right" : "Missed"}:</strong> {q.options[past.answer]}</p>
                {past.paragraph !== null && <button className="link" lang="en" onClick={() => onGo(past.paragraph!)}>See the passage</button>}
              </li>
            );
          })}
        </ol>
        {problem && <p className="error" role="alert">{problem}</p>}
        <button className="button" onClick={onTalk}>Talk it through</button>
        <button className="button quiet" disabled={busy} onClick={onAgain}>{busy ? "Writing your questions…" : "Try new questions"}</button>
      </div>
    );
  }

  const question = quiz.questions[at];
  const past: Answered | undefined = answers.find((a) => a.question === at);
  const shown = past ? question.question.replace(GAP, `“${question.options[past.answer]}”`) : question.question;
  return (
    <div className="stack quiz">
      <p className="muted small">Question {at + 1} of {quiz.questions.length}</p>
      <progress max={quiz.questions.length} value={at + (past ? 1 : 0)} aria-label="Questions answered" />
      <h3 ref={heading} tabIndex={-1} lang={quiz.language}>{shown}</h3>
      <ul className="options" lang={quiz.language}>
        {question.options.map((option, i) => {
          const state = past ? (i === past.answer ? "right" : i === past.choice ? "wrong" : undefined) : undefined;
          return (
            <li key={i}>
              <button data-state={state} disabled={Boolean(past) || picked !== null || lives === 0} aria-busy={picked === i || undefined} onClick={() => void answer(i)}>
                {option}{state && <span lang="en">{state === "right" ? "Right answer" : "Your answer"}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {!past && lives === 0 && !trouble && <p className="notice" role="status">{WAITING}</p>}
      {trouble && <p className={trouble === WAITING ? "notice" : "error"} role="alert">{trouble}</p>}
      {!past && lives === 0 && <Link className="button" href={game}>Play for a life</Link>}
      {past && (
        <>
          <div className="notice" role="status">
            <p><strong>{past.correct ? "Yes!" : "Not quite."}</strong> <span lang={quiz.language}>{past.why}</span></p>
            {past.paragraph !== null && <button className="link" onClick={() => onGo(past.paragraph!)}>See the passage</button>}
          </div>
          <button className="button" onClick={() => setAt(at + 1)}>{at + 1 < quiz.questions.length ? "Next question" : "See your score"}</button>
        </>
      )}
    </div>
  );
}
